"""
Loads the trained package_recommendation_model.joblib and serves
predictions. Single point of contact — app.py imports RecommenderService,
doesn't touch sklearn/joblib directly.
"""
import os

import joblib
import pandas as pd

MODELS_DIR = os.path.join(os.path.dirname(__file__), "..", "models")
MODEL_PATH = os.path.join(MODELS_DIR, "package_recommendation_model.joblib")


class RecommenderService:
    def __init__(self):
        if not os.path.exists(MODEL_PATH):
            raise FileNotFoundError(
                "Recommendation model not found. Run `python ml/train_recommender.py` first "
                f"(expected {MODEL_PATH})."
            )
        bundle = joblib.load(MODEL_PATH)
        self.pipeline = bundle["pipeline"]
        self.numeric_features = bundle["numeric_features"]
        self.categorical_features = bundle["categorical_features"]
        self.classes = bundle["classes"]
        self.model_name = bundle["model_name"]

    def predict(self, payload: dict) -> dict:
        all_features = self.numeric_features + self.categorical_features
        missing = [f for f in all_features if f not in payload]
        if missing:
            raise ValueError(f"Missing required fields: {', '.join(missing)}")

        row = {f: payload[f] for f in all_features}
        X = pd.DataFrame([row])

        proba = self.pipeline.predict_proba(X)[0]
        class_order = self.pipeline.named_steps["clf"].classes_
        probabilities = {cls: float(p) for cls, p in zip(class_order, proba)}

        predicted = max(probabilities, key=probabilities.get)
        confidence = probabilities[predicted]

        return {
            "recommended_package": predicted,
            "probabilities": {k: round(v, 4) for k, v in probabilities.items()},
            "confidence": round(confidence, 4),
        }
