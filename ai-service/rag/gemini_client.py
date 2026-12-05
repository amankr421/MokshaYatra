"""
Thin wrapper around the google-genai SDK. GOOGLE_API_KEY is read from the
environment only — never hardcoded, never returned in any API response,
never sent to the React client.
"""
import os

from .prompt import SYSTEM_INSTRUCTIONS, build_user_prompt

_client = None


def _get_client():
    global _client
    if _client is None:
        from google import genai
        from google.genai import types
        api_key = os.getenv("GOOGLE_API_KEY")
        if not api_key:
            raise RuntimeError("GOOGLE_API_KEY is not set. Copy .env.example to .env and fill it in.")
        _client = genai.Client(api_key=api_key, http_options=types.HttpOptions(timeout=12000))
    return _client


def generate_grounded_answer(query: str, context_chunks: list[dict], history: list[dict] | None = None) -> str:
    if os.getenv("GEMINI_ENABLED") != "true":
        raise RuntimeError("External answer generation is disabled.")
    model = os.getenv("GEMINI_MODEL", "").strip()
    if not model or model.startswith("gemini-2.0-"):
        raise RuntimeError("A supported Gemini model must be configured.")
    client = _get_client()
    user_prompt = build_user_prompt(query, context_chunks, history)

    response = client.models.generate_content(
        model=model,
        contents=user_prompt,
        config={"system_instruction": SYSTEM_INSTRUCTIONS, "temperature": 0.2, "max_output_tokens": 500},
    )
    if not response.text:
        raise RuntimeError("Gemini returned no answer.")
    return response.text
