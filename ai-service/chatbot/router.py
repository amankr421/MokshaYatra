"""
Routes an incoming chat message to either the RAG pipeline (information
questions) or the ML recommendation flow (personalized package advice),
and drives the multi-turn slot-filling conversation for the latter.

Intent classification here is deliberately simple: keyword/pattern
matching in English/Hindi/Hinglish, NOT an LLM call — testable without
network access, fast, and the vocabulary for "I want a recommendation"
is narrow enough that this works reasonably well. See README for
honest limitations and how this could be upgraded to a Gemini-based
classifier for tricky/ambiguous phrasing.
"""
import re

from .slots import (
    FIELD_ORDER,
    QUESTIONS,
    extract_all_mentioned,
    extract_answer_for_field,
    is_complete,
    next_missing_field,
)

RECOMMENDATION_PATTERNS = [
    r"\brecommend\b", r"\bsuggest\b", r"which package", r"what package",
    r"best package", r"suggest.*package", r"package.*suggest",
    r"help me choose", r"which one should i", r"package for me",
    r"kaunsa package", r"konsa package", r"sabse accha package",
    r"mere liye.*package", r"package.*mere liye", r"best.*mujhe",
]

CANCEL_PATTERNS = [r"\bcancel\b", r"\bstop\b", r"never ?mind", r"\brahne do\b", r"\bchhodo\b"]


def looks_like_recommendation_request(message: str) -> bool:
    t = message.lower()
    return any(re.search(p, t) for p in RECOMMENDATION_PATTERNS)


def looks_like_cancel(message: str) -> bool:
    t = message.lower()
    return any(re.search(p, t) for p in CANCEL_PATTERNS)


def new_conversation_state() -> dict:
    return {"mode": "idle", "slots": {}}


def handle_message(message: str, conversation_state: dict | None):
    """
    Returns a dict:
      {
        "intent": "information" | "recommendation_in_progress" | "recommendation_complete" | "cancelled",
        "conversation_state": <updated state to send back next turn>,
        "reply_text": <text to show immediately, for recommendation-flow turns>  (None if intent == "information" — caller should run RAG)
        "collected_slots": <dict, once complete>  (only present when intent == "recommendation_complete")
      }
    """
    state = conversation_state or new_conversation_state()
    state = {"mode": state.get("mode", "idle"), "slots": dict(state.get("slots", {}))}

    in_flow = state["mode"] == "collecting_recommendation"

    if in_flow and looks_like_cancel(message):
        return {
            "intent": "cancelled",
            "conversation_state": new_conversation_state(),
            "reply_text": "No problem, I've cancelled the recommendation. Let me know if you'd like to try again, or ask me anything else about MokshaYatra.",
        }

    starting_fresh = not in_flow and looks_like_recommendation_request(message)

    if not in_flow and not starting_fresh:
        # Plain information / package-info question -> caller runs RAG.
        return {"intent": "information", "conversation_state": state, "reply_text": None}

    if starting_fresh:
        state["mode"] = "collecting_recommendation"
        state["slots"] = extract_all_mentioned(message)
    else:
        # We're mid-flow: parse the answer to the specific field we just
        # asked ONLY. We deliberately do NOT re-run the broad
        # extract_all_mentioned() scan here — several fields share the
        # same generic vocabulary (comfort_level/luxury_preference/
        # booking_urgency can all be "High"/"Medium"/"Low"), so a broad
        # scan on a short one-word answer like "High" would wrongly also
        # fill whichever of those other fields happens to still be empty.
        # The broad scan is only safe on the opening message, where a
        # fuller sentence provides real context for each value mentioned.
        pending = next_missing_field(state["slots"])
        if pending:
            answer = extract_answer_for_field(pending, message)
            if answer is not None:
                state["slots"][pending] = answer

    missing = next_missing_field(state["slots"])

    if missing is None:
        state["mode"] = "idle"
        collected = state["slots"]
        return {
            "intent": "recommendation_complete",
            "conversation_state": new_conversation_state(),
            "reply_text": None,  # caller fills this in after calling the ML model
            "collected_slots": collected,
        }

    question = QUESTIONS[missing]
    filled_count = len(FIELD_ORDER) - len([f for f in FIELD_ORDER if f not in state["slots"]])
    reply = question if filled_count == 0 else f"Got it. {question}"

    return {"intent": "recommendation_in_progress", "conversation_state": state, "reply_text": reply}


def build_recommendation_explanation(result: dict, slots: dict) -> str:
    """Template-based explanation (no LLM call needed) matching the
    brief's example style: 'Based on your budget, family size, trip
    duration and comfort preferences, Gold appears to be the best fit.'"""
    package = result["recommended_package"]
    confidence_pct = round(result["confidence"] * 100)
    return (
        f"Based on your budget (₹{slots.get('budget'):,}), group size ({slots.get('number_of_people')} people), "
        f"trip duration ({slots.get('trip_duration_days')} days), and comfort preferences, "
        f"the **{package}** package appears to be the best fit for you "
        f"({confidence_pct}% match). Would you like to see what's included, or start a booking?"
    )
