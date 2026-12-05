# MokshaYatra — RAG Chatbot Service (Phase 6)

Python + FastAPI service: retrieves grounded context from the MokshaYatra
knowledge base (417 Q&A rows) and research paper, then asks Gemini to
answer using only that context. Rejects out-of-domain questions before
they ever reach Gemini.

## Setup

```bash
pip install -r requirements.txt
cp .env.example .env   # fill in your GOOGLE_API_KEY (get one at aistudio.google.com)

python build_index.py                                    # builds models/index.faiss (run once, and again if data changes)
python -m uvicorn app:app --host 127.0.0.1 --port 8000    # start the service
```

First run of `build_index.py` downloads the `paraphrase-multilingual-MiniLM-L12-v2`
model from Hugging Face (~470MB) — needs real internet access and a few
minutes; it's cached locally after that.

## Endpoints

- `GET /health` — `{status, index_ready, uptime}`
- `GET /api/categories` — categories present in the knowledge base
- `POST /api/chat` — `{message, history}` → `{answer, sources, confidence}`
- `POST /api/recommend` — package recommendation (Phase 7, see below)

## Test

```bash
python test_rag.py            # RAG: the 5 required test queries
python test_recommender.py    # ML: low/medium/high budget scenarios
```

`test_rag.py` runs the 5 required test queries from the brief (4
in-domain, 1 must be rejected — FIFA World Cup question).

## Phase 7 — Package recommendation (fully trained and tested for real)

Unlike the RAG service, this needed no external network access — it's
entirely local (pandas + scikit-learn on the provided CSV) — so it was
**actually trained and tested end-to-end in this environment**, not just
plumbing-tested.

```bash
python ml/train_recommender.py    # trains, compares, saves the best model
```

**Real results from this training run** (2000 rows, 80/20 stratified
split, 5-fold stratified CV, selected by cross-validated macro F1):

| Model | CV F1 (macro) | Test Accuracy | Test F1 (macro) |
|---|---|---|---|
| **Logistic Regression (selected)** | **0.917** | **0.893** | **0.893** |
| Gradient Boosting | 0.897 | 0.868 | 0.869 |
| Random Forest | 0.894 | 0.860 | 0.861 |
| Decision Tree | 0.829 | 0.828 | 0.826 |

Logistic Regression won — the Silver/Gold/Platinum boundaries turned out
close to linearly separable in the encoded feature space (not unusual for
data generated from explicit tiering rules). Full confusion matrix and
per-class precision/recall/F1 are in
`models/package_recommendation_report.json` after training.

Silver is cleanly separated (97.7% precision, 91.9% recall); most
confusion is between adjacent Gold/Platinum tiers.

`POST /api/recommend`'s request/response contract matches the brief's
example exactly. Sanity-tested with real low/medium/high budget scenarios
via `test_recommender.py` — Silver/100% confidence, Gold/93%,
Platinum/100% respectively, all as expected.

## Phase 8 — AI router (RAG + ML unified) — fully tested, real bug caught and fixed

`chatbot/router.py` + `chatbot/slots.py`: classifies each message as an
information question (→ RAG) or a personalized recommendation request
(→ multi-turn slot-filling → ML), and drives the conversation for the
latter. `POST /api/chat` now accepts/returns a `conversation_state` field
— this service stays stateless; the *client* is responsible for sending
back exactly what it received in the previous turn's `conversation_state`.

**Fully testable without network access** (classification/extraction are
regex/keyword-based; the final prediction uses the local Phase 7 model)
— run `python test_chatbot_router.py`, which passes for real:
- Intent classification on 5 information + 4 recommendation queries.
- A full 18-turn conversation, ending in a real ML prediction.
- Mid-conversation cancel.
- **A regression test for a real bug caught during development:**
  `comfort_level`, `luxury_preference`, and `booking_urgency` all share
  the same Low/Medium/High vocabulary. The first version of the slot
  extractor re-scanned the whole message for every field on every turn,
  so answering "High" for `comfort_level` silently also filled
  `luxury_preference=High` — genuine cross-field contamination, caught
  by testing, not hypothetical. Fixed by only doing the broad multi-field
  scan on the opening message and using field-specific parsing for every
  answer after that.

**Honest limitation:** intent classification and slot extraction are
keyword/regex based, not a true NLU/LLM classifier. Works well for the
phrasings tested; arbitrary free-form input (e.g. "maybe around twenty
thousand rupees or so") won't reliably extract a number. Reasonable v1,
not a claim of robust natural language understanding.

## ⚠️ What could and couldn't be tested in the environment that built this

**Phase 7 (ML recommender) was fully testable here — see above,** real
numbers from a real training run. The rest of this section is about
Phase 6 (RAG), which hit real network constraints:

This sandbox has **no outbound network access to huggingface.co or to
Google's Gemini API** (`generativelanguage.googleapis.com`) — both
return `403` from the network egress layer. So the actual embedding
model and Gemini could not be downloaded/called here. Concretely:

**Verified here, with real data:**
- `rag/loaders.py` against the real files — confirmed 417 CSV rows load
  as 417 documents, and the PDF extracts and chunks into 5 overlapping
  ~800-word chunks with coherent, readable text (checked by hand).
- Every file syntax-checks and imports correctly (`fastapi`, `faiss-cpu`,
  `pypdf`, `pandas`, `google-genai` — the SDK itself, not live calls — all
  install and import fine from PyPI in this sandbox).
- **Full request/response plumbing**, end-to-end, using a fake
  deterministic embedder (word-hash based, *not* semantically meaningful)
  standing in for the real model, and a mocked Gemini response standing
  in for a real API call:
  - `build_index.py` builds a FAISS index and metadata file correctly.
  - `retriever.py`'s threshold logic runs and returns `in_domain`
    True/False as designed.
  - `GET /health`, `GET /api/categories` return correct shapes.
  - `POST /api/chat` returns `{answer, sources, confidence}` on a normal
    query, `400` on an empty message, `422` (FastAPI's automatic Pydantic
    validation) on a malformed/missing-field body.

**NOT verified — needs your environment:**
- **Retrieval quality.** The fake embedder used for plumbing tests is
  *not* semantically meaningful (it's word-hashing, essentially noise),
  so it correctly proved the code runs but says nothing about whether the
  real model retrieves the right chunks for a given question. You must
  run `build_index.py` with the real model and sanity-check a handful of
  queries by hand.
- **`SIMILARITY_THRESHOLD = 0.40`** (in `retriever.py` / `.env.example`)
  is a reasonable *starting* value for cosine similarity, not an
  empirically tuned one — I had no way to compute real similarity scores
  here. After building the real index, run `test_rag.py` and check: do
  all 4 in-domain queries clear the threshold, and does the FIFA query
  fall below it? Adjust up/down accordingly.
- **Actual Gemini output quality/grounding** — whether it actually stays
  within the provided context, answers in the right language
  (English/Hindi/Hinglish), and reads naturally. The system prompt in
  `rag/prompt.py` is designed for this but wasn't tested against the real
  model.
- **End-to-end integration** with the Node/Express backend (`AI_SERVICE_URL`
  env var on that side isn't wired up yet — that's Phase 10, frontend/backend
  integration).

## Design notes

- **CSV rows are treated as atomic documents** (no further chunking) —
  each Q&A pair is short and self-contained already.
- **PDF chunking**: word-based, 800 words per chunk with 150-word overlap,
  dependency-free. Fine for a ~15-page paper; would want a smarter
  (sentence-aware) splitter for much longer documents.
- **Cosine similarity via inner product**: embeddings are L2-normalized
  at encode time, so `faiss.IndexFlatIP` (inner product) is equivalent to
  cosine similarity without needing a separate normalization step at
  query time.
- **`confidence` in the API response** is the retrieval similarity score
  of the best-matching chunk — i.e. "how relevant was what we retrieved",
  not a claim about the factual correctness of Gemini's generated text
  (which isn't something this service can measure).
- **Two-layer anti-hallucination**: the similarity threshold rejects
  clearly out-of-domain queries before Gemini is ever called; the system
  prompt additionally instructs Gemini to refuse if the provided context
  is insufficient, as defense in depth for borderline cases that clear
  the threshold but aren't well-covered by the retrieved chunks.
