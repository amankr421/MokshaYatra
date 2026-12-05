"""
MokshaYatra RAG service. Run with:
    python -m uvicorn app:app --host 127.0.0.1 --port 8000
Requires `python build_index.py` to have been run at least once first.
"""
import os
import time
import hmac
import re
from typing import Literal

from dotenv import load_dotenv
load_dotenv()

from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, StringConstraints
from typing import Annotated

from retriever import Retriever
from rag.gemini_client import generate_grounded_answer
from ml.recommender import RecommenderService
from chatbot.router import handle_message, build_recommendation_explanation, new_conversation_state

_production = os.getenv("AI_ENV") == "production"
_started_at = time.monotonic()
app = FastAPI(
    title="MokshaYatra RAG Service",
    docs_url=None if _production else "/docs",
    redoc_url=None if _production else "/redoc",
    openapi_url=None if _production else "/openapi.json",
)


@app.middleware("http")
async def internal_access(request, call_next):
    if request.url.path.startswith("/api/"):
        expected = os.getenv("AI_INTERNAL_TOKEN", "")
        provided = request.headers.get("X-Internal-AI-Token", "")
        if (_production and len(expected) < 32) or (expected and not hmac.compare_digest(expected.encode(), provided.encode())):
            return JSONResponse(status_code=401, content={"detail": "Service authorization required."})
    return await call_next(request)

_retriever = None
_recommender = None


def get_retriever() -> Retriever:
    global _retriever
    if _retriever is None:
        _retriever = Retriever()
    return _retriever


def get_recommender() -> RecommenderService:
    global _recommender
    if _recommender is None:
        _recommender = RecommenderService()
    return _recommender


@app.on_event("startup")
def warm_up():
    """
    Loads the embedding model and FAISS index at service startup instead
    of lazily on the first real chat request. Without this, the FIRST
    /api/chat call after a fresh `uvicorn` start pays the full cost of
    loading sentence-transformers' model into memory — which can take
    well over 30 seconds on a slower machine — and the Node backend's
    proxy (backend/services/aiServiceClient.js) times out at 30s,
    surfacing a confusing "AI service unreachable" error even though the
    service is actually fine, just slow to wake up. Subsequent requests
    were always fast; this just moves that one-time cost to boot instead
    of onto whichever user happens to send the first message.

    Deliberately broad exception handling: warm-up is an optimization,
    not a requirement — if it fails for ANY reason (missing index, a
    dependency issue, a transient network blip talking to Hugging Face),
    the service should still start and fall back to lazy-loading on
    first request, not crash entirely. An earlier version of this only
    caught FileNotFoundError and was caught failing exactly this way in
    testing: a missing dependency raised ModuleNotFoundError instead and
    took the whole app down at startup.
    """
    try:
        from rag.embeddings import get_embedder
        get_embedder()
        get_retriever()
        print("AI service warm-up complete (embedding model + FAISS index loaded).")
    except FileNotFoundError:
        print("AI service started, but no RAG index found yet — run build_index.py.")
    except Exception as e:
        print(f"AI service warm-up skipped due to an error ({e}); will lazy-load on first request instead.")

    try:
        get_recommender()
    except FileNotFoundError:
        print("AI service started, but no trained ML model found yet — run ml/train_recommender.py.")
    except Exception as e:
        print(f"ML model warm-up skipped due to an error ({e}); will lazy-load on first request instead.")


ShortText = Annotated[str, StringConstraints(max_length=80)]


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=1500)


class ConversationState(BaseModel):
    mode: Literal["idle", "collecting_recommendation"]
    slots: dict[ShortText, int | ShortText] = Field(max_length=18)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    history: list[ChatMessage] = Field(default_factory=list, max_length=6)
    # Carries recommendation slot-filling progress across turns. The
    # client (Node backend / React) should send back exactly what it
    # received in the previous response's `conversation_state` — this
    # service is stateless, the client holds the conversation state.
    conversation_state: ConversationState | None = None


class ChatResponse(BaseModel):
    answer: str
    sources: list[dict]
    confidence: float
    intent: str
    conversation_state: dict
    recommendation: dict | None = None


class RecommendRequest(BaseModel):
    customer_age: int
    number_of_people: int
    elderly_members: int
    children: int
    budget: int
    trip_duration_days: int
    accommodation_preference: str
    transport_preference: str
    meal_preference: str
    panda_assistance: str
    ritual_assistance: str
    comfort_level: str
    airport_pickup_required: str
    station_pickup_required: str
    luxury_preference: str
    language_support_required: str
    travel_distance_km: int
    booking_urgency: str


class RecommendResponse(BaseModel):
    recommended_package: str
    probabilities: dict[str, float]
    confidence: float


OUT_OF_DOMAIN_REPLY = (
    "I'm not able to find information about that in the MokshaYatra knowledge base. "
    "I can help with questions about Pind Daan rituals, Gaya Ji, Pitru Paksha, "
    "our pilgrimage packages, and booking — feel free to ask about any of those."
)

SENSITIVE_TEXT = re.compile(
    r"[A-Z0-9._%+\-]+@[A-Z0-9.\-]+|(?<!\w)(?:\+91[\s-]?)?\d(?:[\s-]?\d){9,17}(?!\w)",
    re.IGNORECASE,
)
COMMERCIAL_QUERY = re.compile(
    r"\b(price|cost|rate|availability|available|refund|cancellation|upi|payment|contact|phone|kitna|kitne|kimat|paise)\b|₹|कीमत|भुगतान|उपलब्ध|किराया",
    re.IGNORECASE,
)


@app.get("/health")
def health():
    index_ready = os.path.exists(os.path.join(os.path.dirname(__file__), "models", "index.faiss"))
    return {
        "status": "ok", "index_ready": index_ready,
        "retriever_loaded": _retriever is not None, "recommender_loaded": _recommender is not None,
        "uptime": time.monotonic() - _started_at,
    }


@app.get("/api/categories")
def categories():
    try:
        return {"categories": get_retriever().categories()}
    except FileNotFoundError:
        raise HTTPException(status_code=503, detail="Knowledge lookup is unavailable.")


@app.post("/api/chat", response_model=ChatResponse)
def chat(req: ChatRequest):
    if not req.message or not req.message.strip():
        raise HTTPException(status_code=400, detail="message must not be empty")

    # --- Step 1: route the message (RAG vs. recommendation flow) ---
    user_message = SENSITIVE_TEXT.sub("[redacted]", req.message)
    routed = handle_message(user_message, req.conversation_state.model_dump() if req.conversation_state else None)
    intent = routed["intent"]

    # --- Recommendation flow: cancelled ---
    if intent == "cancelled":
        return ChatResponse(
            answer=routed["reply_text"],
            sources=[],
            confidence=1.0,
            intent=intent,
            conversation_state=routed["conversation_state"],
        )

    # --- Recommendation flow: still collecting slots, ask the next question ---
    if intent == "recommendation_in_progress":
        return ChatResponse(
            answer=routed["reply_text"],
            sources=[],
            confidence=1.0,
            intent=intent,
            conversation_state=routed["conversation_state"],
        )

    # --- Recommendation flow: all 18 fields collected -> call the ML model ---
    if intent == "recommendation_complete":
        try:
            recommender = get_recommender()
        except FileNotFoundError:
            raise HTTPException(status_code=503, detail="Package recommendations are unavailable.")

        slots = routed["collected_slots"]
        try:
            result = recommender.predict(slots)
        except (ValueError, TypeError):
            # Shouldn't normally happen (router only completes once every
            # field is filled) but fail safely rather than 500.
            raise HTTPException(status_code=400, detail="Check the recommendation inputs.")

        explanation = build_recommendation_explanation(result, slots)
        return ChatResponse(
            answer=explanation,
            sources=[],
            confidence=result["confidence"],
            intent=intent,
            conversation_state=new_conversation_state(),
            recommendation=result,
        )

    # --- Otherwise: an information / package-details question -> RAG ---
    if COMMERCIAL_QUERY.search(user_message):
        return ChatResponse(
            answer="Please check the Packages and Booking Policy pages or contact MokshaYatra for current prices, availability and payment help.",
            sources=[], confidence=0, intent="information", conversation_state=routed["conversation_state"],
        )
    try:
        retriever = get_retriever()
    except FileNotFoundError:
        raise HTTPException(status_code=503, detail="Knowledge lookup is unavailable.")

    results, in_domain = retriever.search(user_message)

    if not in_domain:
        return ChatResponse(
            answer=OUT_OF_DOMAIN_REPLY,
            sources=[],
            # Confidence here reflects "confidence this is in-domain", not
            # "confidence in an answer" — there is no answer, by design.
            confidence=round(results[0]["score"], 3) if results else 0.0,
            intent="information",
            conversation_state=routed["conversation_state"],
        )

    try:
        history = [{"role": item.role, "content": SENSITIVE_TEXT.sub("[redacted]", item.content)} for item in req.history]
        answer = generate_grounded_answer(user_message, results, history)
    except Exception:
        raise HTTPException(status_code=503, detail="The assistant is temporarily unavailable.")

    sources = [
        {
            "category": r["chunk"]["category"],
            "source_type": r["chunk"]["source"],
            "score": round(r["score"], 3),
        }
        for r in results
    ]
    # Confidence = retrieval similarity of the best match. This measures
    # "how relevant was the retrieved context", which is what we can
    # actually verify — not a claim about factual correctness of Gemini's
    # generated text, which we have no way to measure here.
    confidence = round(results[0]["score"], 3)

    return ChatResponse(
        answer=answer,
        sources=sources,
        confidence=confidence,
        intent="information",
        conversation_state=routed["conversation_state"],
    )


@app.post("/api/recommend", response_model=RecommendResponse)
def recommend(req: RecommendRequest):
    try:
        recommender = get_recommender()
    except FileNotFoundError:
        raise HTTPException(status_code=503, detail="Package recommendations are unavailable.")

    try:
        result = recommender.predict(req.model_dump())
    except ValueError:
        raise HTTPException(status_code=400, detail="Check the recommendation inputs.")

    return RecommendResponse(**result)
