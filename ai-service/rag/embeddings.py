"""
Single point of contact for the multilingual embedding model
(paraphrase-multilingual-MiniLM-L12-v2 — chosen per spec for its
Hindi/English/Hinglish coverage in a small, fast 384-dim model).

Loaded lazily and cached as a module-level singleton so build_index.py
and the FastAPI app don't each pay model-load cost separately within the
same process.
"""
import os

_MODEL_NAME = os.getenv("EMBEDDING_MODEL", "paraphrase-multilingual-MiniLM-L12-v2")
_model = None


def get_embedder():
    global _model
    if _model is None:
        # Imported lazily so importing this module doesn't require
        # sentence-transformers/torch unless embeddings are actually used
        # (keeps `python -m pytest rag/` fast for anything that doesn't
        # need real embeddings).
        from sentence_transformers import SentenceTransformer
        _model = SentenceTransformer(_MODEL_NAME)
    return _model


def embed_texts(texts: list[str]):
    """Returns a numpy array of shape (len(texts), embedding_dim), L2-normalized
    so inner product search in FAISS is equivalent to cosine similarity."""
    model = get_embedder()
    embeddings = model.encode(texts, normalize_embeddings=True, show_progress_bar=False)
    return embeddings


def embed_query(text: str):
    return embed_texts([text])[0]
