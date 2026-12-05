"""
Trains and compares 4 classifiers for package recommendation, selects the
best one, and saves it (with preprocessing) to
models/package_recommendation_model.joblib.

    python ml/train_recommender.py

CRITICAL dataset detail: the literal string "None" in meal_preference is a
VALID CATEGORY (368 of 2000 rows), not missing data — the CSV is read with
keep_default_na=False specifically so pandas doesn't turn it into NaN.
"""
import json
import os
import time

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.tree import DecisionTreeClassifier
import joblib

DATA_PATH = os.path.join(os.path.dirname(__file__), "..", "data", "raw", "MokshaYatra_Package_Recommendation_2000_FINAL.csv")
MODELS_DIR = os.path.join(os.path.dirname(__file__), "..", "models")
MODEL_PATH = os.path.join(MODELS_DIR, "package_recommendation_model.joblib")
REPORT_PATH = os.path.join(MODELS_DIR, "package_recommendation_report.json")

TARGET = "recommended_package"
EXCLUDE = ["customer_id"]

NUMERIC_FEATURES = [
    "customer_age", "number_of_people", "elderly_members", "children",
    "budget", "trip_duration_days", "travel_distance_km",
]
CATEGORICAL_FEATURES = [
    "accommodation_preference", "transport_preference", "meal_preference",
    "panda_assistance", "ritual_assistance", "comfort_level",
    "airport_pickup_required", "station_pickup_required", "luxury_preference",
    "language_support_required", "booking_urgency",
]


def load_data():
    # keep_default_na=False: "None" in meal_preference is a real category, not NaN.
    df = pd.read_csv(DATA_PATH, keep_default_na=False)
    assert not df.duplicated().any(), "Unexpected duplicate rows in the dataset"
    X = df[NUMERIC_FEATURES + CATEGORICAL_FEATURES]
    y = df[TARGET]
    return X, y


def build_preprocessor():
    return ColumnTransformer(
        transformers=[
            ("num", StandardScaler(), NUMERIC_FEATURES),
            ("cat", OneHotEncoder(handle_unknown="ignore"), CATEGORICAL_FEATURES),
        ]
    )


def candidate_models():
    return {
        "LogisticRegression": LogisticRegression(max_iter=1000, random_state=42),
        "DecisionTree": DecisionTreeClassifier(random_state=42),
        "RandomForest": RandomForestClassifier(n_estimators=200, random_state=42),
        "GradientBoosting": GradientBoostingClassifier(random_state=42),
    }


def main():
    os.makedirs(MODELS_DIR, exist_ok=True)
    X, y = load_data()

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, stratify=y, random_state=42
    )

    preprocessor = build_preprocessor()
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)

    results = {}
    fitted_pipelines = {}

    for name, model in candidate_models().items():
        pipeline = Pipeline([("preprocess", preprocessor), ("clf", model)])

        cv_scores = cross_val_score(pipeline, X_train, y_train, cv=cv, scoring="f1_macro")

        pipeline.fit(X_train, y_train)
        y_pred = pipeline.predict(X_test)

        results[name] = {
            "cv_f1_macro_mean": float(cv_scores.mean()),
            "cv_f1_macro_std": float(cv_scores.std()),
            "test_accuracy": float(accuracy_score(y_test, y_pred)),
            "test_precision_macro": float(precision_score(y_test, y_pred, average="macro")),
            "test_recall_macro": float(recall_score(y_test, y_pred, average="macro")),
            "test_f1_macro": float(f1_score(y_test, y_pred, average="macro")),
            "confusion_matrix": confusion_matrix(y_test, y_pred, labels=sorted(y.unique())).tolist(),
            "confusion_matrix_labels": sorted(y.unique().tolist()),
            "classification_report": classification_report(y_test, y_pred, output_dict=True),
        }
        fitted_pipelines[name] = pipeline

        print(f"{name}: CV f1_macro={cv_scores.mean():.4f} (+/-{cv_scores.std():.4f}), "
              f"test_accuracy={results[name]['test_accuracy']:.4f}, "
              f"test_f1_macro={results[name]['test_f1_macro']:.4f}")

    # Select best model by cross-validated macro F1 (more informative than
    # raw accuracy across 3 classes, though classes here are close to
    # balanced already: Silver 680 / Gold 660 / Platinum 660).
    best_name = max(results, key=lambda n: results[n]["cv_f1_macro_mean"])
    best_pipeline = fitted_pipelines[best_name]
    print(f"\nBest model: {best_name}")

    joblib.dump(
        {
            "pipeline": best_pipeline,
            "model_name": best_name,
            "numeric_features": NUMERIC_FEATURES,
            "categorical_features": CATEGORICAL_FEATURES,
            "classes": sorted(y.unique().tolist()),
        },
        MODEL_PATH,
    )

    report = {
        "trained_at": time.strftime("%Y-%m-%d %H:%M:%S"),
        "dataset_rows": len(X),
        "train_rows": len(X_train),
        "test_rows": len(X_test),
        "class_distribution": y.value_counts().to_dict(),
        "best_model": best_name,
        "all_results": results,
    }
    with open(REPORT_PATH, "w") as f:
        json.dump(report, f, indent=2)

    print(f"\nSaved model to {MODEL_PATH}")
    print(f"Saved report to {REPORT_PATH}")


if __name__ == "__main__":
    main()
