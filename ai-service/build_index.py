"""
Builds the FAISS index from the two RAG data sources and persists it
(along with chunk metadata) under models/. Run this once, and again
whenever the source data changes:

    python build_index.py

Never modifies data/raw/*.csv or *.pdf — read-only per project rules.
"""
import json
import os
import time

import faiss
import numpy as np

from rag.loaders import load_all_documents
from rag.embeddings import embed_texts

DATA_DIR = os.path.join(os.path.dirname(__file__), "data", "raw")
MODELS_DIR = os.path.join(os.path.dirname(__file__), "models")

CSV_PATH = os.path.join(DATA_DIR, "MokshaYatra_Gaya_Knowledge_Cleaned.csv")
PDF_PATH = os.path.join(DATA_DIR, "MokshaYatra_FaithTech_Pilgrimage_Model.pdf")

INDEX_PATH = os.path.join(MODELS_DIR, "index.faiss")
METADATA_PATH = os.path.join(MODELS_DIR, "chunks_metadata.json")
MANIFEST_PATH = os.path.join(MODELS_DIR, "manifest.json")


def main():
    os.makedirs(MODELS_DIR, exist_ok=True)

    print(f"Loading documents from {CSV_PATH} and {PDF_PATH} ...")
    docs = load_all_documents(CSV_PATH, PDF_PATH)
    print(f"Loaded {len(docs)} documents "
          f"({sum(1 for d in docs if d.source == 'knowledge_base')} from CSV, "
          f"{sum(1 for d in docs if d.source == 'research_paper')} from PDF).")

    print("Embedding documents (this loads the multilingual model on first run)...")
    texts = [d.text for d in docs]
    embeddings = embed_texts(texts)
    embeddings = np.asarray(embeddings, dtype="float32")

    dim = embeddings.shape[1]
    index = faiss.IndexFlatIP(dim)  # inner product on L2-normalized vectors = cosine similarity
    index.add(embeddings)

    faiss.write_index(index, INDEX_PATH)

    metadata = [
        {
            "id": d.id,
            "text": d.text,
            "source": d.source,
            "category": d.category,
            "metadata": d.metadata,
        }
        for d in docs
    ]
    with open(METADATA_PATH, "w", encoding="utf-8") as f:
        json.dump(metadata, f, ensure_ascii=False, indent=2)

    manifest = {
        "built_at": time.strftime("%Y-%m-%d %H:%M:%S"),
        "num_documents": len(docs),
        "embedding_dim": dim,
        "embedding_model": os.getenv("EMBEDDING_MODEL", "paraphrase-multilingual-MiniLM-L12-v2"),
    }
    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)

    print(f"Index built: {len(docs)} vectors, dim={dim}")
    print(f"Saved to {INDEX_PATH} and {METADATA_PATH}")


if __name__ == "__main__":
    main()
