import asyncio
import re
import time

import httpx

from src.config import settings, split_cloudflare_credentials
from src.services.llm.key_rotator import gemini_rotator
from src.utils.logger import logger

_GEMINI_TIMEOUT_SECONDS = 10
_COOLDOWN_SECONDS = 600


class EmbeddingService:
    """Create embeddings and say which model made them.

    Vectors from different models cannot be compared, even at the same size.
    Each result therefore carries its model, and ``collection_for`` keeps every
    model's vectors in a separate collection.
    """

    def __init__(self):
        self.model = settings.embedding_model
        self.fallback_model = settings.cloudflare_embedding_model
        self._cache: dict[str, tuple[list[float], str]] = {}
        self._cache_max = 500
        self._retry_after: dict[str, float] = {}

    @staticmethod
    def collection_for(base: str, model: str) -> str:
        return f"{base}-{re.sub(r'[^a-z0-9]+', '-', model.lower()).strip('-')}"[:63].rstrip("-")

    def collections(self, base: str) -> list[str]:
        """Every collection that may hold current vectors."""
        return [self.collection_for(base, model) for model in (self.model, self.fallback_model)]

    async def _gemini(self, text: str) -> list[float]:
        from google.genai import types

        def request(client):
            return client.models.embed_content(
                model=self.model,
                contents=text,
                config=types.EmbedContentConfig(output_dimensionality=settings.embedding_dimension),
            )

        async with asyncio.timeout(_GEMINI_TIMEOUT_SECONDS):
            result = await gemini_rotator.execute_with_retry(request)
        return list(result.embeddings[0].values or []) if result.embeddings else []

    async def _cloudflare(self, text: str) -> list[float]:
        last_error: Exception | None = None
        async with httpx.AsyncClient(timeout=15) as client:
            for account_id, token in split_cloudflare_credentials(
                settings.cloudflare_account_id, settings.cloudflare_api_token
            ):
                try:
                    response = await client.post(
                        f"https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run/{self.fallback_model}",
                        headers={"Authorization": f"Bearer {token}"},
                        json={"text": [text]},
                    )
                    response.raise_for_status()
                    return list(response.json()["result"]["data"][0])
                except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as exc:
                    last_error = exc
        if last_error:
            raise last_error
        return []

    async def embed(self, text: str) -> tuple[list[float], str]:
        """Return ``(vector, model)``, or ``([], "")`` when no provider works.

        An unusable placeholder vector is never returned: storing or searching
        with one makes unrelated passages look like matches.
        """
        if text in self._cache:
            return self._cache[text]

        providers = []
        if settings.gemini_api_key:
            providers.append((self.model, self._gemini))
        if settings.cloudflare_account_id and settings.cloudflare_api_token:
            providers.append((self.fallback_model, self._cloudflare))

        for model, request in providers:
            if time.monotonic() < self._retry_after.get(model, 0):
                continue
            try:
                vector = await request(text)
                if len(vector) != settings.embedding_dimension:
                    raise ValueError(f"expected {settings.embedding_dimension} dimensions, got {len(vector)}")
            except Exception as exc:
                self._retry_after[model] = time.monotonic() + _COOLDOWN_SECONDS
                logger.warning(f"Embedding model {model} is unavailable: {str(exc)[:200] or type(exc).__name__}")
                continue
            while len(self._cache) >= self._cache_max:
                self._cache.pop(next(iter(self._cache)), None)
            self._cache[text] = (vector, model)
            return vector, model
        return [], ""

    async def embed_batch(self, texts: list[str]) -> list[tuple[list[float], str]]:
        if not texts:
            return []
        # Settle provider availability once before fanning out.
        first = await self.embed(texts[0])
        limit = asyncio.Semaphore(10)

        async def bounded(text: str) -> tuple[list[float], str]:
            async with limit:
                return await self.embed(text)

        return [first, *await asyncio.gather(*[bounded(text) for text in texts[1:]])]


embedding_service = EmbeddingService()
