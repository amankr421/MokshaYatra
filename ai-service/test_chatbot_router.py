"""
Tests the Phase 8 AI router: intent classification (information vs.
recommendation), the full 18-field slot-filling conversation, and the
cancel path. Pure Python, no network/model dependency — runs for real.

    python test_chatbot_router.py
"""
from fastapi.testclient import TestClient
from app import app
from chatbot.router import looks_like_recommendation_request

client = TestClient(app)


def test_intent_classification():
    info_queries = [
        "What is Pind Daan?", "Pind Daan kya hai?", "What is included in Gold?",
        "Gold aur Platinum mein kya difference hai?", "Who won the FIFA World Cup in 2022?",
    ]
    rec_queries = [
        "Which package is best for me?", "Mere liye best package suggest karo.",
        "My budget is 20000, which package should I choose?", "Help me choose a package",
    ]
    for q in info_queries:
        assert not looks_like_recommendation_request(q), f"FAIL: {q!r} misclassified as recommendation"
    for q in rec_queries:
        assert looks_like_recommendation_request(q), f"FAIL: {q!r} misclassified as information"
    print("PASS: intent classification (5 information, 4 recommendation queries)")


def test_full_recommendation_conversation():
    turns = [
        "Mere liye best package suggest karo",
        "20000", "4", "3", "65", "2", "0", "Private", "AC", "Satvik",
        "Experienced", "Personalized", "High", "Medium", "No", "Yes", "No", "500", "Medium",
    ]
    state = None
    data = None
    for msg in turns:
        resp = client.post("/api/chat", json={"message": msg, "history": [], "conversation_state": state})
        assert resp.status_code == 200, f"FAIL: turn {msg!r} returned {resp.status_code}"
        data = resp.json()
        state = data["conversation_state"]

    assert data["intent"] == "recommendation_complete"
    assert data["recommendation"] is not None
    assert data["recommendation"]["recommended_package"] in ("Silver", "Gold", "Platinum")
    print(f"PASS: 18-turn conversation completed -> {data['recommendation']}")


def test_cancel_flow():
    r1 = client.post("/api/chat", json={"message": "best package suggest karo", "history": [], "conversation_state": None})
    state = r1.json()["conversation_state"]
    assert state["mode"] == "collecting_recommendation"

    r2 = client.post("/api/chat", json={"message": "actually cancel", "history": [], "conversation_state": state})
    data = r2.json()
    assert data["intent"] == "cancelled"
    assert data["conversation_state"]["mode"] == "idle"
    print("PASS: cancel mid-flow resets conversation state")


def test_ambiguous_generic_values_dont_cross_contaminate():
    """Regression test for a real bug caught during development: short
    generic answers like 'High' were leaking into the wrong field because
    comfort_level/luxury_preference/booking_urgency all share the same
    Low/Medium/High vocabulary."""
    state = None
    resp = client.post("/api/chat", json={"message": "suggest a package for me", "history": [], "conversation_state": state})
    state = resp.json()["conversation_state"]
    # Fill everything up to comfort_level with distinct values first.
    for msg in ["15000", "2", "3", "40", "0", "0", "Private", "AC", "Satvik", "Experienced", "Personalized"]:
        resp = client.post("/api/chat", json={"message": msg, "history": [], "conversation_state": state})
        state = resp.json()["conversation_state"]

    # Now answer comfort_level with "High" — luxury_preference and
    # booking_urgency must NOT get silently filled with "High" too.
    resp = client.post("/api/chat", json={"message": "High", "history": [], "conversation_state": state})
    data = resp.json()
    slots = data["conversation_state"]["slots"]
    assert slots.get("comfort_level") == "High"
    assert "luxury_preference" not in slots, f"FAIL: cross-contamination, luxury_preference={slots.get('luxury_preference')}"
    assert "booking_urgency" not in slots, f"FAIL: cross-contamination, booking_urgency={slots.get('booking_urgency')}"
    print("PASS: no cross-field contamination between fields sharing Low/Medium/High vocabulary")


if __name__ == "__main__":
    test_intent_classification()
    test_full_recommendation_conversation()
    test_cancel_flow()
    test_ambiguous_generic_values_dont_cross_contaminate()
    print("\nAll Phase 8 router tests passed.")
