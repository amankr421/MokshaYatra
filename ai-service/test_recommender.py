"""
Runs the 3 required test scenarios from the project brief (low / medium /
high budget) against the real trained model and prints actual results —
no mocking needed here, everything runs fully locally (scikit-learn, no
external network dependency).

    python test_recommender.py
"""
from fastapi.testclient import TestClient
from app import app

client = TestClient(app)

BASE = {
    "customer_age": 45,
    "number_of_people": 2,
    "elderly_members": 0,
    "children": 0,
    "trip_duration_days": 3,
    "airport_pickup_required": "No",
    "station_pickup_required": "Yes",
    "language_support_required": "No",
    "travel_distance_km": 500,
    "booking_urgency": "Medium",
}

SCENARIOS = {
    "Low budget / basic everything": {
        **BASE,
        "budget": 8000,
        "accommodation_preference": "Basic",
        "transport_preference": "Local",
        "meal_preference": "None",
        "panda_assistance": "Basic",
        "ritual_assistance": "Basic",
        "comfort_level": "Basic",
        "luxury_preference": "Low",
    },
    "Medium budget / mid-tier everything": {
        **BASE,
        "budget": 16000,
        "accommodation_preference": "Private",
        "transport_preference": "AC",
        "meal_preference": "Satvik",
        "panda_assistance": "Experienced",
        "ritual_assistance": "Personalized",
        "comfort_level": "Moderate",
        "luxury_preference": "Medium",
    },
    "High budget / luxury everything": {
        **BASE,
        "budget": 30000,
        "accommodation_preference": "Luxury",
        "transport_preference": "Premium AC",
        "meal_preference": "All Meals",
        "panda_assistance": "Senior",
        "ritual_assistance": "Complete",
        "comfort_level": "High",
        "luxury_preference": "High",
        "airport_pickup_required": "Yes",
    },
}


def main():
    for label, payload in SCENARIOS.items():
        resp = client.post("/api/recommend", json=payload)
        print(f"--- {label} ---")
        print(f"Status: {resp.status_code}")
        print(resp.json())
        print()


if __name__ == "__main__":
    main()
