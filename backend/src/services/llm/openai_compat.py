"""OpenAI-compatible LLM provider (used by OpenRouter, Groq, etc.)."""

import asyncio
import base64
import re
from collections.abc import AsyncGenerator
from typing import Any, Optional

import httpx

from src.config import split_provider_keys
from src.services.llm.base import BaseLLMProvider
from src.services.llm.model_catalog import discover_model, is_model_error, remember_model, resolved_model
from src.utils.logger import logger

_THINK_BLOCK_RE = re.compile(r"<think>.*?(?:</think>\s*|\Z)", re.S)


def strip_reasoning(text: str) -> str:
    """Remove inline ``<think>`` blocks some reasoning models return as text."""
    return _THINK_BLOCK_RE.sub("", text or "").lstrip() if "<think>" in (text or "") else (text or "")


class ReasoningFilter:
    """Drop a leading ``<think>…</think>`` block from a token stream."""

    def __init__(self) -> None:
        self._buffer = ""
        self._state = "start"

    def feed(self, text: str) -> str:
        if self._state == "answer":
            return text
        self._buffer += text
        if self._state == "start":
            stripped = self._buffer.lstrip()
            if stripped.startswith("<think>"):
                self._state = "thinking"
            elif "<think>".startswith(stripped):
                return ""  # Could still become an opening tag.
            else:
                self._state = "answer"
                return self._take()
        end = self._buffer.find("</think>")
        if end < 0:
            return ""
        self._buffer = self._buffer[end + len("</think>"):].lstrip()
        self._state = "answer"
        return self._take()

    def flush(self) -> str:
        return self._take() if self._state == "start" else ""

    def _take(self) -> str:
        text, self._buffer = self._buffer, ""
        return text


class OpenAICompatibleProvider(BaseLLMProvider):
    def __init__(
        self,
        name: str,
        api_key: str,
        model: str,
        base_url: str,
        timeout_seconds: int = 30,
        vision_model: str = "",
        extra_body: Optional[dict[str, Any]] = None,
    ):
        self.name = name
        self.keys = split_provider_keys(api_key, name.lower())
        self.model = model
        self.vision_model = vision_model
        self.extra_body = extra_body or {}
        self.base_url = base_url
        self.timeout_seconds = timeout_seconds
        self.clients = []
        self._current_idx = 0
        self._lock = asyncio.Lock()
        self._initialized = False

    def _init_clients(self):
        if self._initialized:
            return
        if not self.keys:
            raise ValueError(f"{self.name} API key not configured")

        from openai import AsyncOpenAI

        for key in self.keys:
            try:
                client = AsyncOpenAI(
                    api_key=key,
                    base_url=self.base_url,
                    timeout=self.timeout_seconds,
                )
                self.clients.append((key, client))
            except Exception as e:
                logger.error(f"Failed to initialize {self.name} client: {e}")

        if not self.clients:
            raise ValueError(f"No valid API keys could be initialized for {self.name}")

        logger.info(f"{self.name} provider initialized with {len(self.clients)} key(s) and model: {self.model}")
        self._initialized = True

    def _request_options(self) -> dict[str, Any]:
        return {"extra_body": self.extra_body} if self.extra_body else {}

    async def _recover_model(self, error: Exception, key: str, failed_model: str) -> bool:
        """Switch to a live model when the configured one has been retired."""
        if not is_model_error(getattr(error, "status_code", None), str(error)):
            return False
        async with httpx.AsyncClient() as client:
            replacement = await discover_model(client, self.base_url, key, {failed_model})
        if not replacement:
            return False
        remember_model(self.base_url, replacement)
        return True

    async def generate(
        self,
        prompt: str,
        system_instruction: Optional[str] = None,
        temperature: float = 0.7,
        max_output_tokens: int = 4096,
    ) -> str:
        self._init_clients()
        attempts = len(self.clients)

        async with self._lock:
            start_idx = self._current_idx

        messages = []
        if system_instruction:
            messages.append({"role": "system", "content": system_instruction})
        messages.append({"role": "user", "content": prompt})

        last_error = None
        for i in range(attempts):
            idx = (start_idx + i) % attempts
            key, client = self.clients[idx]
            masked_key = f"...{key[-4:]}" if len(key) > 4 else "..."

            model = resolved_model(self.base_url, self.model)
            try:
                request = {
                    "messages": messages,
                    "temperature": temperature,
                    "max_tokens": max_output_tokens,
                    **self._request_options(),
                }
                try:
                    response = await client.chat.completions.create(model=model, **request)
                except Exception as model_error:
                    if not await self._recover_model(model_error, key, model):
                        raise
                    model = resolved_model(self.base_url, self.model)
                    response = await client.chat.completions.create(model=model, **request)

                # A successful response makes this key the preferred starting
                # point for the next request from the same provider.
                async with self._lock:
                    self._current_idx = idx

                return strip_reasoning(response.choices[0].message.content or "")
            except Exception as e:
                last_error = e
                err_msg = str(e)
                if "429" in err_msg or "quota" in err_msg.lower() or "rate" in err_msg.lower() or "limit" in err_msg.lower():
                    logger.warning(
                        f"{self.name} API key rotation: Key {masked_key} rate limited/exhausted. "
                        f"Error: {err_msg}. Retrying with next key..."
                    )
                else:
                    logger.warning(
                        f"{self.name} API key rotation: Call failed with key {masked_key}. "
                        f"Error: {err_msg}. Retrying with next key..."
                    )

        logger.error(f"All {attempts} API keys for {self.name} failed.")
        if last_error is None:
            raise RuntimeError(f"{self.name} has no usable API clients")
        raise last_error

    async def generate_stream(
        self,
        prompt: str,
        system_instruction: Optional[str] = None,
        temperature: float = 0.7,
        max_output_tokens: int = 4096,
    ) -> AsyncGenerator[str, None]:
        """Stream one coherent generation without replaying partial output.

        A second key is safe only before anything has reached the caller. Once
        a chunk has been yielded, retrying the prompt with another key/model can
        concatenate two independent generations in one assistant message.
        """
        self._init_clients()
        attempts = len(self.clients)

        async with self._lock:
            start_idx = self._current_idx

        messages = []
        if system_instruction:
            messages.append({"role": "system", "content": system_instruction})
        messages.append({"role": "user", "content": prompt})

        last_error = None
        for i in range(attempts):
            idx = (start_idx + i) % attempts
            key, client = self.clients[idx]
            masked_key = f"...{key[-4:]}" if len(key) > 4 else "..."
            emitted = False

            model = resolved_model(self.base_url, self.model)
            try:
                request = {
                    "messages": messages,
                    "temperature": temperature,
                    "max_tokens": max_output_tokens,
                    "stream": True,
                    **self._request_options(),
                }
                try:
                    stream = await client.chat.completions.create(model=model, **request)
                except Exception as model_error:
                    if not await self._recover_model(model_error, key, model):
                        raise
                    model = resolved_model(self.base_url, self.model)
                    stream = await client.chat.completions.create(model=model, **request)

                reasoning_filter = ReasoningFilter()
                async for chunk in stream:
                    delta = chunk.choices[0].delta if chunk.choices else None
                    if delta and delta.content:
                        visible = reasoning_filter.feed(delta.content)
                        if visible:
                            emitted = True
                            yield visible
                tail = reasoning_filter.flush()
                if tail:
                    emitted = True
                    yield tail

                # Only mark the key as preferred after the stream completes.
                # A stream that dies halfway through is not a healthy success.
                async with self._lock:
                    self._current_idx = idx
                return

            except Exception as e:
                last_error = e
                err_msg = str(e)

                # Never replay a prompt once any text is visible to the caller.
                # Let the outer streaming layer surface/handle the interruption
                # rather than corrupting one message with a second generation.
                if emitted:
                    logger.warning(
                        f"{self.name} stream interrupted after emitting output with key {masked_key}; "
                        "not retrying another key to avoid duplicate/mixed text."
                    )
                    raise

                if "429" in err_msg or "quota" in err_msg.lower() or "rate" in err_msg.lower() or "limit" in err_msg.lower():
                    logger.warning(
                        f"{self.name} API key rotation: Key {masked_key} rate limited/exhausted before output. "
                        f"Error: {err_msg}. Retrying with next key..."
                    )
                else:
                    logger.warning(
                        f"{self.name} API key rotation: Call failed before output with key {masked_key}. "
                        f"Error: {err_msg}. Retrying with next key..."
                    )

        logger.error(f"All {attempts} API keys for {self.name} failed for streaming.")
        if last_error is None:
            raise RuntimeError(f"{self.name} has no usable API clients")
        raise last_error

    async def generate_multimodal(
        self,
        prompt: str,
        image_bytes: bytes,
        mime_type: str = "image/png",
        max_output_tokens: int = 4096,
    ) -> str:
        """Answer a prompt about an image using this provider's vision model."""
        if not self.vision_model:
            raise NotImplementedError(f"{self.name} has no vision model configured")
        self._init_clients()
        data_url = f"data:{mime_type};base64,{base64.b64encode(image_bytes).decode('ascii')}"
        messages = [{
            "role": "user",
            "content": [
                {"type": "text", "text": prompt},
                {"type": "image_url", "image_url": {"url": data_url}},
            ],
        }]
        last_error: Exception | None = None
        for _, client in self.clients:
            try:
                response = await client.chat.completions.create(
                    model=self.vision_model,
                    messages=messages,
                    temperature=0.1,
                    max_tokens=max_output_tokens,
                    timeout=max(self.timeout_seconds, 40),
                    **self._request_options(),
                )
                text = strip_reasoning(response.choices[0].message.content or "").strip()
                if text:
                    return text
                last_error = RuntimeError(f"{self.name} vision model returned an empty response")
            except Exception as exc:
                last_error = exc
                logger.warning("%s vision request failed: %s", self.name, str(exc)[:300])
        raise last_error or RuntimeError(f"{self.name} has no usable API clients")
