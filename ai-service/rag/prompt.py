"""
Builds the grounded prompt sent to Gemini. Two layers of anti-hallucination
defense: (1) retriever.py already refuses to call this at all if nothing
relevant was retrieved, and (2) this system prompt tells the model to only
use the provided context and refuse otherwise — defense in depth, not
relying on either layer alone.
"""

SYSTEM_INSTRUCTIONS = """You are the MokshaYatra assistant, helping pilgrims with questions about \
Pind Daan rituals, Gaya Ji, Pitru Paksha, and MokshaYatra's pilgrimage packages.

Rules you must follow strictly:
1. Answer ONLY using the information in the "Context" section below. Do not use outside knowledge.
2. If the context does not contain enough information to answer, say so politely and clearly \
   state that this information is not currently available in the MokshaYatra knowledge base. \
   Do not guess or make up prices, package inclusions, ritual requirements, dates, availability, \
   contact information, booking policies, or religious claims.
3. Reply in the SAME language style as the user's question — if they wrote in Hindi, reply in \
   Hindi; if Hinglish (Romanized Hindi), reply in Hinglish; if English, reply in English.
4. Be warm and respectful — many users are asking about grief, ancestors, and religious ritual.
5. Keep answers concise and directly useful; don't pad with generic filler.
"""


def build_user_prompt(query: str, context_chunks: list[dict], history: list[dict] | None = None) -> str:
    context_text = "\n\n".join(
        f"[Source {i+1} — {c['chunk']['category']}]\n{c['chunk']['text'][:2500]}"
        for i, c in enumerate(context_chunks)
    )

    history_text = ""
    if history:
        history_text = "\n".join(
            f"{'User' if h.get('role') == 'user' else 'Assistant'}: {h.get('content', '')}"
            for h in history[-6:]  # last few turns only, keep prompt small
        )
        history_text = f"\nConversation so far:\n{history_text}\n"

    return f"""Context:
{context_text}
{history_text}
User's question: {query}

Answer using only the context above, following all the rules."""
