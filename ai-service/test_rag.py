"""
Runs the 5 required test queries from the project brief against a running
instance of app.py (via TestClient — no separate server process needed)
and prints the results. Queries 1-4 must be answered from the knowledge
base / research paper; query 5 must be politely rejected as out-of-domain.

    python test_rag.py

Requires: `python build_index.py` already run, and GOOGLE_API_KEY set in
.env (queries 1-4 call Gemini; query 5 does not, since it's rejected
before reaching Gemini).
"""
import sys

from fastapi.testclient import TestClient

TEST_QUERIES = [
    "What is Pind Daan?",
    "Pind Daan kya hai?",
    "Pind Daan ke liye kya samagri chahiye?",
    "What are the four core principles of the MokshaYatra Faith-Tech model?",
    "Who won the FIFA World Cup in 2022?",  # must be rejected as out-of-domain
]


def main():
    try:
        from app import app
    except FileNotFoundError as e:
        print(f"Cannot start app — {e}")
        sys.exit(1)

    client = TestClient(app)

    health = client.get("/health").json()
    print(f"Health check: {health}\n")
    if not health.get("index_ready"):
        print("Index not built yet — run `python build_index.py` first.")
        sys.exit(1)

    results = []
    for i, query in enumerate(TEST_QUERIES, 1):
        print(f"--- Test {i}: {query!r} ---")
        try:
            resp = client.post("/api/chat", json={"message": query, "history": []})
            data = resp.json()
            print(f"Status: {resp.status_code}")
            print(f"Answer: {data.get('answer', data.get('detail'))}")
            print(f"Sources: {data.get('sources')}")
            print(f"Confidence: {data.get('confidence')}")
            results.append((query, resp.status_code, data))
        except Exception as e:
            print(f"ERROR: {e}")
            results.append((query, None, {"error": str(e)}))
        print()

    # Sanity-check query 5 was actually rejected (empty sources = didn't
    # reach Gemini), not just answered with low confidence.
    last_query, last_status, last_data = results[-1]
    if last_status == 200 and not last_data.get("sources"):
        print("PASS: out-of-domain query correctly rejected without calling Gemini.")
    else:
        print("CHECK MANUALLY: out-of-domain query may not have been rejected as expected.")


if __name__ == "__main__":
    main()
