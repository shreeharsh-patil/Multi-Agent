"""Self-healing model selection for OpenAI-compatible and Gemini providers.

Hosted environment variables outlive the models they name.  When a provider
answers "no such model", the credential is still good, so instead of writing the
whole provider off we ask it which models it serves and pick a known-good one.

Only models named here (or explicitly free ones, for aggregators that mix free
and premium models) are ever selected automatically, so recovery can never
silently move a user onto an expensive model.
"""

from __future__ import annotations

import re

import httpx

from src.utils.logger import logger

# base-URL host fragment -> ordered preferences
_PREFERRED_MODELS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("generativelanguage.googleapis.com", ("gemini-3.7-flash", "gemini-flash-latest")),
    ("api.groq.com", ("qwen/qwen3.8-27b", "openai/gpt-oss-120b")),
    ("openrouter.ai", (
        "nvidia/nemotron-3-ultra-550b-a55b:free",
        "z-ai/glm-5.3:free",
        "google/gemma-4-31b-it:free",
        "openrouter/free",
    )),
    ("api.mistral.ai", ("mistral-large-latest", "mistral-medium-latest", "mistral-small-latest")),
    ("api.aiand.com", ("qwen/qwen3.8-27b", "zai-org/glm-5.3-flash", "openai/gpt-oss-120b")),
    ("router.bynara.id", ("glm-5.3-flash-free", "gpt-6-luna-free", "mistral-medium-free")),
    ("api.moonshot", ("kimi-latest",)),
)
# Aggregators where any "free" model is an acceptable last choice.
_FREE_FALLBACK_HOSTS = ("openrouter.ai", "router.bynara.id")
_GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta"

# base URL -> model discovered at runtime (process-local, never persisted)
_resolved_models: dict[str, str] = {}

_MODEL_ERROR_RE = re.compile(
    r"model[_ ]not[_ ]found|model.{0,120}(?:not exist|not found|decommissioned|deprecated|"
    r"unsupported|not supported|unavailable|invalid)|no endpoints found|unknown model|invalid model|no such model",
    re.I | re.S,
)


def _key(api_base: str | None) -> str:
    return (api_base or _GEMINI_BASE).rstrip("/")


def resolved_model(api_base: str | None, configured: str) -> str:
    """Return the runtime replacement for a retired model, if one was found."""
    return _resolved_models.get(_key(api_base), configured)


def reset_resolved_models() -> None:
    _resolved_models.clear()


def is_model_error(status_code: int | None, detail: str) -> bool:
    """Distinguish "this model is gone" from bad credentials or bad requests."""
    if status_code == 404:
        return True
    return status_code in {None, 400, 422} and bool(_MODEL_ERROR_RE.search(detail or ""))


def choose_model(api_base: str | None, available: list[str], exclude: set[str]) -> str | None:
    base = _key(api_base)
    candidates = {model for model in available if model not in exclude}
    for host, preferred in _PREFERRED_MODELS:
        if host in base:
            for model in preferred:
                if model in candidates:
                    return model
    if any(host in base for host in _FREE_FALLBACK_HOSTS):
        return next((m for m in available if m in candidates and re.search(r"[:\-/]free$", m)), None)
    return None


async def discover_model(
    client: httpx.AsyncClient,
    api_base: str | None,
    api_key: str,
    failed_models: set[str],
) -> str | None:
    """Ask a provider for its live catalogue and pick a supported replacement."""
    base = _key(api_base)
    is_gemini = "generativelanguage.googleapis.com" in base
    headers = {"x-goog-api-key": api_key} if is_gemini else {"Authorization": f"Bearer {api_key}"}
    try:
        response = await client.get(
            f"{base}/models",
            headers=headers,
            params={"pageSize": 200} if is_gemini else None,
            timeout=15.0,
        )
        if response.status_code != 200:
            return None
        payload = response.json()
    except (httpx.HTTPError, ValueError):
        return None
    if not isinstance(payload, dict):
        return None
    if is_gemini:
        available = [str(item.get("name", "")).removeprefix("models/") for item in payload.get("models", [])]
    else:
        available = [str(item.get("id", "")) for item in payload.get("data", []) if isinstance(item, dict)]
    return choose_model(api_base, available, failed_models)


def remember_model(api_base: str | None, model: str) -> None:
    base = _key(api_base)
    if _resolved_models.get(base) != model:
        _resolved_models[base] = model
        logger.warning("Configured model is unavailable at %s; using %s", base.split("//")[-1].split("/")[0], model)
