"""
Loads the two RAG data sources and turns them into a flat list of
retrievable Document objects. Original source files are NEVER modified —
read-only, per the project's data-protection rules.
"""
from dataclasses import dataclass, field
from pathlib import Path
import pandas as pd
from pypdf import PdfReader


@dataclass
class Document:
    id: str
    text: str          # what gets embedded (question + answer, or a PDF chunk)
    source: str         # "knowledge_base" | "research_paper"
    category: str = "General"
    metadata: dict = field(default_factory=dict)


def load_knowledge_csv(csv_path: str) -> list[Document]:
    """
    Loads MokshaYatra_Gaya_Knowledge_Cleaned.csv (417 Q&A rows:
    ID, Category, Question, Answer, Source). Each row becomes one
    Document — the Q&A pair is short and self-contained, so it doesn't
    need further chunking.
    """
    df = pd.read_csv(csv_path)
    docs = []
    for _, row in df.iterrows():
        question = str(row["Question"]).strip()
        answer = str(row["Answer"]).strip()
        docs.append(
            Document(
                id=f"csv-{row['ID']}",
                text=f"Q: {question}\nA: {answer}",
                source="knowledge_base",
                category=str(row.get("Category", "General")),
                metadata={
                    "question": question,
                    "answer": answer,
                    "original_source": str(row.get("Source", "")),
                },
            )
        )
    return docs


def load_research_paper(pdf_path: str, chunk_size: int = 800, chunk_overlap: int = 150) -> list[Document]:
    """
    Extracts text from the FaithTech research paper PDF and splits it into
    overlapping word-based chunks (simple, dependency-free, and fine for
    a ~15-page paper — no need for a heavier semantic chunker here).
    """
    reader = PdfReader(pdf_path)
    full_text = "\n".join(page.extract_text() or "" for page in reader.pages)
    # Collapse excess whitespace from PDF text extraction.
    words = full_text.split()

    chunks = []
    start = 0
    idx = 0
    while start < len(words):
        end = min(start + chunk_size, len(words))
        chunk_text = " ".join(words[start:end])
        chunks.append(
            Document(
                id=f"pdf-{idx}",
                text=chunk_text,
                source="research_paper",
                category="Research Paper",
                metadata={"pdf": Path(pdf_path).name, "chunk_index": idx},
            )
        )
        idx += 1
        if end == len(words):
            break
        start = end - chunk_overlap

    return chunks


def load_all_documents(csv_path: str, pdf_path: str) -> list[Document]:
    return load_knowledge_csv(csv_path) + load_research_paper(pdf_path)
