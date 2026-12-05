"""
Defines the 18 fields the recommendation model needs, in the order the
chatbot asks for them, plus lightweight (regex/keyword, no LLM) extraction
logic for pulling values out of free-text answers in English/Hindi/Hinglish.

This is NOT a general-purpose NLU system — it's a pragmatic slot-filler
that works well when the bot asks one specific question and the person
answers that question, with a best-effort pass to also pick up anything
volunteered upfront (e.g. "My budget is 20000, which package should I
choose?" should capture budget=20000 immediately). See README for the
honest limitations of this approach.
"""
import re

NUMERIC_FIELDS = [
    "budget", "number_of_people", "trip_duration_days", "customer_age",
    "elderly_members", "children", "travel_distance_km",
]

CATEGORICAL_VOCAB = {
    "accommodation_preference": {
        "Basic": ["basic"], "Shared": ["shared"], "Private": ["private"], "Luxury": ["luxury", "luxurious"],
    },
    "transport_preference": {
        "Local": ["local"], "AC": ["ac", "a/c", "air conditioned", "air-conditioned"], "Premium AC": ["premium ac", "premium"],
    },
    "meal_preference": {
        "Satvik": ["satvik", "sattvik", "veg", "vegetarian"], "All Meals": ["all meals", "all meal", "full meals"], "None": ["none", "no meals", "nahi chahiye", "not needed"],
    },
    "panda_assistance": {
        "Basic": ["basic"], "Experienced": ["experienced", "experience"], "Senior": ["senior"],
    },
    "ritual_assistance": {
        "Basic": ["basic"], "Personalized": ["personalized", "personalised", "custom"], "Complete": ["complete", "full", "poora", "poori"],
    },
    "comfort_level": {
        "Basic": ["basic"], "Moderate": ["moderate", "medium comfort"], "High": ["high"],
    },
    "luxury_preference": {
        "Low": ["low"], "Medium": ["medium", "medium"], "High": ["high"],
    },
    "booking_urgency": {
        "Low": ["low", "no rush", "not urgent"], "Medium": ["medium"], "High": ["high", "urgent", "asap", "jaldi"],
    },
}

YES_NO_FIELDS = ["airport_pickup_required", "station_pickup_required", "language_support_required"]
YES_WORDS = {"yes", "haan", "han", "ha", "yeah", "yep", "chahiye", "zaroor", "sure"}
NO_WORDS = {"no", "nahi", "nahin", "na", "nope", "not needed", "not required"}

FIELD_ORDER = [
    "budget", "number_of_people", "trip_duration_days", "customer_age",
    "elderly_members", "children", "accommodation_preference",
    "transport_preference", "meal_preference", "panda_assistance",
    "ritual_assistance", "comfort_level", "luxury_preference",
    "airport_pickup_required", "station_pickup_required",
    "language_support_required", "travel_distance_km", "booking_urgency",
]

QUESTIONS = {
    "budget": "What's your approximate budget for this trip (in ₹)?",
    "number_of_people": "How many people will be travelling?",
    "trip_duration_days": "How many days is the trip?",
    "customer_age": "What's your age?",
    "elderly_members": "How many elderly members (60+) are in the group? (0 if none)",
    "children": "How many children are in the group? (0 if none)",
    "accommodation_preference": "What accommodation would you prefer — Basic, Shared, Private, or Luxury?",
    "transport_preference": "What transport would you like — Local, AC, or Premium AC?",
    "meal_preference": "Any meal preference — Satvik, All Meals, or None?",
    "panda_assistance": "What level of Panda Ji assistance do you need — Basic, Experienced, or Senior?",
    "ritual_assistance": "How much ritual assistance would you like — Basic, Personalized, or Complete?",
    "comfort_level": "What comfort level are you looking for — Basic, Moderate, or High?",
    "luxury_preference": "How much luxury do you prefer — Low, Medium, or High?",
    "airport_pickup_required": "Do you need airport pickup? (Yes/No)",
    "station_pickup_required": "Do you need railway station pickup? (Yes/No)",
    "language_support_required": "Do you need language support / translation assistance? (Yes/No)",
    "travel_distance_km": "Roughly how far will you be travelling to reach Gaya (in km)?",
    "booking_urgency": "How soon are you looking to book — Low, Medium, or High urgency?",
}

# Keywords that hint a field is mentioned even before it's explicitly
# asked, so upfront statements like "my budget is 20000" get captured.
NUMERIC_HINTS = {
    "budget": [r"budget\D{0,10}(\d{3,7})", r"(\d{3,7})\D{0,10}budget", r"₹\s?(\d{3,7})"],
    "number_of_people": [r"(\d{1,2})\s*(people|person|log|members|pilgrims)"],
    "trip_duration_days": [r"(\d{1,2})\s*(days|din|day)"],
    "customer_age": [r"(?:age|umar|saal)\D{0,5}(\d{1,3})", r"\b(\d{1,3})\s*(?:years old|saal|yrs)"],
    "elderly_members": [r"(\d{1,2})\s*elderly"],
    "children": [r"(\d{1,2})\s*(children|child|kids|bachche)"],
    "travel_distance_km": [r"(\d{2,5})\s*km"],
}


def extract_number(text: str) -> int | None:
    m = re.search(r"\d+", text.replace(",", ""))
    return int(m.group()) if m else None


def extract_yes_no(text: str) -> str | None:
    t = text.lower().strip()
    if any(re.search(r"\b" + re.escape(w) + r"\b", t) for w in YES_WORDS):
        return "Yes"
    if any(re.search(r"\b" + re.escape(w) + r"\b", t) for w in NO_WORDS):
        return "No"
    return None


def extract_categorical(field: str, text: str) -> str | None:
    t = text.lower()
    for value, synonyms in CATEGORICAL_VOCAB[field].items():
        for syn in synonyms:
            # Word-boundary match — plain substring matching would let
            # short tokens like "ac" false-positive inside unrelated
            # words (e.g. "package" contains "ac").
            if re.search(r"\b" + re.escape(syn) + r"\b", t):
                return value
    return None


def extract_answer_for_field(field: str, text: str):
    """Parse the answer to a SPECIFIC field we just asked about — the
    common, reliable case."""
    if field in YES_NO_FIELDS:
        return extract_yes_no(text)
    if field in CATEGORICAL_VOCAB:
        return extract_categorical(field, text)
    if field in NUMERIC_FIELDS:
        return extract_number(text)
    return None


def extract_all_mentioned(text: str) -> dict:
    """Best-effort scan of free text for ANY of the 18 fields, used once
    when recommendation intent is first detected so upfront details
    ("my budget is 20000") aren't re-asked."""
    found = {}
    t = text.lower()

    for field, patterns in NUMERIC_HINTS.items():
        for pattern in patterns:
            m = re.search(pattern, t)
            if m:
                found[field] = int(m.group(1))
                break

    for field in CATEGORICAL_VOCAB:
        value = extract_categorical(field, t)
        if value:
            found[field] = value

    for field in YES_NO_FIELDS:
        # Only trust a bare yes/no scan for these if the field name (or a
        # close synonym) is actually mentioned, to avoid a stray "yes"
        # elsewhere in the sentence being misattributed.
        keyword = field.split("_")[0]  # "airport" / "station" / "language"
        if keyword in t:
            value = extract_yes_no(t)
            if value:
                found[field] = value

    return found


def next_missing_field(slots: dict) -> str | None:
    for field in FIELD_ORDER:
        if field not in slots or slots[field] in (None, ""):
            return field
    return None


def is_complete(slots: dict) -> bool:
    return next_missing_field(slots) is None
