"""
Loads the persisted FAISS index + chunk metadata and answers similarity
queries. Also implements the out-of-domain guard: if the best match's
similarity score is below SIMILARITY_THRESHOLD, the query is considered
outside the MokshaYatra knowledge base and the caller (app.py) should NOT
forward it to Gemini at all — this is enforced here, not left to the LLM's
judgement, so an off-topic question never even reaches the model.
"""
import json
import os

import faiss
import numpy as np

from rag.embeddings import embed_query

MODELS_DIR = os.path.join(os.path.dirname(__file__), "models")
INDEX_PATH = os.path.join(MODELS_DIR, "index.faiss")
METADATA_PATH = os.path.join(MODELS_DIR, "chunks_metadata.json")

# Cosine similarity threshold (vectors are L2-normalized, so inner product
# == cosine similarity, range [-1, 1]). Tuned conservatively: prefer to
# reject borderline queries and say "not in the knowledge base" rather
# than hallucinate. Should be re-tuned empirically once real embeddings
# are available (see README — this is a starting value, not measured).
SIMILARITY_THRESHOLD = float(os.getenv("SIMILARITY_THRESHOLD", "0.40"))
TOP_K = int(os.getenv("RETRIEVAL_TOP_K", "4"))


class Retriever:
    def __init__(self):
        if not os.path.exists(INDEX_PATH) or not os.path.exists(METADATA_PATH):
            raise FileNotFoundError(
                "RAG index not found. Run `python build_index.py` first "
                f"(expected {INDEX_PATH} and {METADATA_PATH})."
            )
        self.index = faiss.read_index(INDEX_PATH)
        with open(METADATA_PATH, "r", encoding="utf-8") as f:
            self.metadata = json.load(f)

    def search(self, query: str, top_k: int = TOP_K):
        """Returns (results, in_domain). results is a list of
        {chunk, score} sorted by descending similarity. in_domain is False
        if the best score is below SIMILARITY_THRESHOLD — the caller
        should not call Gemini in that case."""
        query_vec = np.asarray([embed_query(query)], dtype="float32")
        scores, indices = self.index.search(query_vec, top_k)

        results = []
        for score, idx in zip(scores[0], indices[0]):
            if idx == -1:
                continue
            results.append({"chunk": self.metadata[idx], "score": float(score)})

        in_domain = bool(results) and results[0]["score"] >= SIMILARITY_THRESHOLD
        return results, in_domain

    def categories(self):
        cats = sorted({c["category"] for c in self.metadata if c["source"] == "knowledge_base"})
        return cats
