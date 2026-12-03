"""Provider/key rotation for ADK model instances.

Native Google Search grounding remains on Gemini. Other ADK agents can use
the official ADK LiteLLM connector against configured OpenAI-compatible
providers without falling out of the ADK runtime.

Routing is deliberately *preference based*, not round-robin. A healthy primary
route is reused across requests for consistent answer quality. The fallback
cursor advances only after a real runtime failure and resets after a successful
response. This prevents adjacent chat turns from silently switching models.

Failed credentials are benched, not banned: every failure category has a
cooldown after which the key is re-tested in the background and readmitted if it
works again. A brief outage while the server boots therefore cannot remove a
healthy provider until the next deploy.
"""

from __future__ import annotations

import asyncio
import hashlib
import re
import time
from dataclasses import dataclass

import httpx

from src.config import settings, split_cloudflare_credentials, split_provider_keys
from src.services.llm.model_catalog import (
    discover_model,
    is_model_error,
    remember_model,
    reset_resolved_models,
    resolved_model,
)
from src.utils.logger import logger

# Seconds before a failed credential is tested again.
_RETRY_AFTER_SECONDS = {
    "timeout_or_network": 45.0,
    "provider_unavailable": 45.0,
    "rate_limited": 60.0,
    "empty_response": 120.0,
    "provider_error": 120.0,
    "request_or_model": 900.0,
    "model_or_endpoint": 900.0,
    "authentication": 3600.0,
    "credits": 3600.0,
}
_MAX_RETRY_AFTER_SECONDS = 3600.0
# Once one route works, wait only this long for a more preferred one.
_PREFERRED_ROUTE_GRACE_SECONDS = 2.5


@dataclass(frozen=True)
class AdkModelRoute:
    provider: str
    model: str
    api_key: str
    api_base: str | None = None


class AdkModelRotator:
    def __init__(self) -> None:
        # These are failover cursors, not round-robin request cursors. They
        # remain at the preferred route until record_failure() advances them.
        self._route_index = 0
        self._fast_route_index = 0
        self._key_indices: dict[str, int] = {}
        self._blocked_keys: set[str] = set()
        self._blocked_reasons: dict[str, str] = {}
        self._lock = asyncio.Lock()
        self._probe_lock = asyncio.Lock()
        self._credentials_probed = False
        # Identities whose first probe has not finished yet.
        self._pending: set[str] = set()
        self._retry_at: dict[str, float] = {}
        self._failure_counts: dict[str, int] = {}
        self._probe_task: asyncio.Task | None = None
        self._recheck_task: asyncio.Task | None = None

    @staticmethod
    def _keys(value: str, provider: str) -> list[str]:
        """Split comma-separated and accidentally concatenated provider keys."""
        return split_provider_keys(value, provider)

    @staticmethod
    def _providers(fast: bool = False) -> list[tuple[str, str, str, str | None]]:
        providers = [
            # Gemini runs the ADK control plane and native Google Search. Try
            # it first; external providers remain ADK worker fallbacks.
            ("gemini", settings.gemini_model, settings.gemini_api_key, None),
            ("groq", settings.groq_model, settings.groq_api_key, "https://api.groq.com/openai/v1"),
            ("openrouter", settings.openrouter_model, settings.openrouter_api_key, settings.openrouter_base_url),
            ("mistral", settings.mistral_model, settings.mistral_api_key, settings.mistral_base_url),
            ("openai", settings.aiand_model, settings.aiand_api_key, settings.aiand_base_url),
            ("openai", settings.nararouter_model, settings.nararouter_api_key, settings.nararouter_base_url),
            ("openai", settings.kimi_model, settings.kimi_api_key, settings.kimi_base_url),
        ]
        # Workers AI is OpenAI-compatible, so the image credentials double as a
        # tool-calling chat route. It sits last to keep its daily allowance free
        # for image generation while other providers are healthy.
        tokens_by_account: dict[str, list[str]] = {}
        for account_id, token in split_cloudflare_credentials(
            settings.cloudflare_account_id, settings.cloudflare_api_token
        ):
            tokens_by_account.setdefault(account_id, []).append(token)
        for account_id, tokens in tokens_by_account.items():
            providers.append((
                "openai",
                settings.cloudflare_chat_model,
                ",".join(tokens),
                f"https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1",
            ))
        providers = [
            (provider, resolved_model(base, model), keys, base)
            for provider, model, keys, base in providers
        ]
        if fast:
            priority = {"groq": 0, "gemini": 1, "openrouter": 2}
            providers.sort(key=lambda item: priority.get(item[0], 3))
        return providers

    async def _select_route(self, *, fast: bool = False) -> AdkModelRoute:
        """Select the currently preferred healthy route.

        The cursor is intentionally not advanced here. Merely receiving a new
        user request is not a reason to change models. ``record_failure`` moves
        the cursor to a fallback; ``record_success`` moves it back to the best
        healthy route for the next request.
        """
        await self.probe_credentials()
        self._schedule_recheck()
        enabled = self._enabled_routes(fast)
        if not enabled:
            # Nothing is usable right now. Re-test benched credentials before
            # giving up, because an outage may already be over.
            await self._recheck(force=True)
            enabled = self._enabled_routes(fast)
        if not enabled:
            raise ValueError("No ADK model provider is configured.")

        async with self._lock:
            index = self._fast_route_index if fast else self._route_index
            # A provider can disappear after credential quarantine. Clamp the
            # failover cursor so we never skip the new first healthy provider.
            if index >= len(enabled):
                index = 0
                if fast:
                    self._fast_route_index = 0
                else:
                    self._route_index = 0
            provider, model, keys, base = enabled[index]
            identity = f"{provider}:{base or 'google'}"
            key_index = self._key_indices.get(identity, 0)
            key = keys[key_index % len(keys)]
            # Rotate keys within a provider for quota distribution, while
            # keeping the provider/model itself stable for answer consistency.
            self._key_indices[identity] = (key_index + 1) % len(keys)
            return AdkModelRoute(provider=provider, model=model, api_key=key, api_base=base)

    def _is_ready(self, identity: str) -> bool:
        return identity not in self._blocked_keys and identity not in self._pending

    def _enabled_routes(self, fast: bool) -> list[tuple[str, str, list[str], str | None]]:
        return [
            (provider, model, healthy_keys, base)
            for provider, model, keys, base in self._providers(fast=fast)
            if (
                healthy_keys := [
                    key for key in self._keys(keys, provider)
                    if self._is_ready(self._key_identity(provider, model, base, key))
                ]
            )
        ]

    def _block(self, identity: str, category: str) -> None:
        failures = self._failure_counts.get(identity, 0) + 1
        self._failure_counts[identity] = failures
        delay = _RETRY_AFTER_SECONDS.get(category, 120.0) * (2 ** min(failures - 1, 5))
        self._blocked_keys.add(identity)
        self._blocked_reasons[identity] = category
        self._retry_at[identity] = time.monotonic() + min(delay, _MAX_RETRY_AFTER_SECONDS)

    def _unblock(self, identity: str) -> None:
        self._blocked_keys.discard(identity)
        self._blocked_reasons.pop(identity, None)
        self._retry_at.pop(identity, None)
        self._failure_counts.pop(identity, None)

    async def next_route(self) -> AdkModelRoute:
        """Select the best healthy route for full ADK orchestration."""
        return await self._select_route()

    async def next_fast_route(self) -> AdkModelRoute:
        """Select the best healthy low-latency route, preferring Groq."""
        return await self._select_route(fast=True)

    async def next_gemini_route(self) -> AdkModelRoute:
        """Select a healthy Gemini key for ADK control and Google grounding."""
        await self.probe_credentials()
        self._schedule_recheck()
        provider = "gemini"
        model = resolved_model(None, settings.gemini_model)
        keys = [
            key for key in self._keys(settings.gemini_api_key, provider)
            if self._is_ready(self._key_identity(provider, model, None, key))
        ]
        if not keys:
            raise ValueError("No healthy Gemini API key is configured for ADK Google Search grounding.")

        async with self._lock:
            identity = "gemini:google:grounding"
            key_index = self._key_indices.get(identity, 0)
            key = keys[key_index % len(keys)]
            self._key_indices[identity] = (key_index + 1) % len(keys)
            return AdkModelRoute(provider=provider, model=model, api_key=key)

    @staticmethod
    def _failure_category(status_code: int | None = None, *, empty: bool = False) -> str:
        if empty:
            return "empty_response"
        if status_code in {401, 403}:
            return "authentication"
        if status_code == 402:
            return "credits"
        if status_code == 404:
            return "model_or_endpoint"
        if status_code == 429:
            return "rate_limited"
        if status_code is not None and status_code >= 500:
            return "provider_unavailable"
        if status_code in {400, 405, 409, 422}:
            return "request_or_model"
        if status_code is not None:
            return "provider_error"
        return "timeout_or_network"

    @staticmethod
    def _has_generated_content(provider: str, payload: object) -> bool:
        if not isinstance(payload, dict):
            return False
        if provider == "gemini":
            candidates = payload.get("candidates") or []
            return any(
                isinstance(part, dict) and bool(str(part.get("text") or "").strip())
                for candidate in candidates if isinstance(candidate, dict)
                for part in ((candidate.get("content") or {}).get("parts") or [])
                if isinstance(candidate.get("content"), dict)
            )
        choices = payload.get("choices") or []
        return any(
            isinstance(choice, dict)
            and isinstance(choice.get("message"), dict)
            and bool(str(choice["message"].get("content") or "").strip())
            for choice in choices
        )

    def start_probe(self) -> None:
        """Begin testing every credential without blocking the caller."""
        if self._credentials_probed or (self._probe_task and not self._probe_task.done()):
            return
        self._probe_task = asyncio.create_task(self._probe_all())

    async def probe_credentials(self) -> None:
        """Wait until a route that completes a real generation is available.

        Model-list checks produced false positives: a key could list a model but
        still fail chat because of quota, endpoint, timeout, or empty-output
        errors. Every key is tested against the generation endpoint the ADK
        adapter uses. Slow or dead keys keep probing in the background instead
        of delaying the first answer.
        """
        if self._credentials_probed:
            return
        async with self._probe_lock:
            if self._credentials_probed:
                return
            self.start_probe()
        task = self._probe_task
        if task is None:
            return
        first_ready_at: float | None = None
        while not task.done():
            if self._enabled_routes(False):
                now = time.monotonic()
                first_ready_at = first_ready_at or now
                preferred = self._enabled_routes(False)[0][0]
                if preferred == "gemini" or now - first_ready_at >= _PREFERRED_ROUTE_GRACE_SECONDS:
                    return
            await asyncio.wait({task}, timeout=0.1)
        # Surface unexpected programming errors instead of hiding them.
        task.result()

    def _probe_client(self) -> httpx.AsyncClient:
        probe_seconds = float(max(3, settings.adk_provider_probe_timeout_seconds))
        return httpx.AsyncClient(
            timeout=httpx.Timeout(probe_seconds, connect=min(5.0, probe_seconds)),
            follow_redirects=True,
        )

    async def _probe_all(self) -> None:
        targets = [
            (provider, model, key, base)
            for provider, model, raw_keys, base in self._providers()
            for key in self._keys(raw_keys, provider)
        ]
        self._pending.update(
            self._key_identity(provider, model, base, key) for provider, model, key, base in targets
        )
        try:
            async with self._probe_client() as client:
                await asyncio.gather(*(self._probe_one(client, *target) for target in targets))
        finally:
            self._pending.clear()
            self._credentials_probed = True
        logger.info("ADK provider probe complete", extra={"provider_routes": self.health_summary()})

    def _schedule_recheck(self) -> None:
        """Re-test benched credentials whose cooldown has elapsed."""
        if self._recheck_task and not self._recheck_task.done():
            return
        now = time.monotonic()
        if any(now >= self._retry_at.get(identity, float("inf")) for identity in self._blocked_keys):
            self._recheck_task = asyncio.create_task(self._recheck())

    async def _recheck(self, force: bool = False) -> None:
        now = time.monotonic()
        targets = []
        for provider, model, raw_keys, base in self._providers():
            for key in self._keys(raw_keys, provider):
                identity = self._key_identity(provider, model, base, key)
                if identity not in self._blocked_keys or identity not in self._retry_at:
                    continue
                transient = self._blocked_reasons.get(identity) not in {"authentication", "credits"}
                if now >= self._retry_at[identity] or (force and transient):
                    targets.append((provider, model, key, base))
        if not targets:
            return
        async with self._probe_client() as client:
            await asyncio.gather(*(self._probe_one(client, *target) for target in targets))

    async def _generate_once(
        self, client: httpx.AsyncClient, provider: str, model: str, key: str, base: str | None
    ) -> tuple[str | None, bool]:
        """Return ``(failure category, whether the model itself is missing)``."""
        if provider == "gemini":
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
            headers = {"x-goog-api-key": key}
            body = {
                "contents": [{"role": "user", "parts": [{"text": "Reply only OK"}]}],
                # Thinking models spend output budget before visible text.
                "generationConfig": {"maxOutputTokens": 256, "temperature": 0},
            }
        else:
            url = f"{(base or '').rstrip('/')}/chat/completions"
            headers = {"Authorization": f"Bearer {key}"}
            body = {
                "model": model,
                "messages": [{"role": "user", "content": "Reply only OK"}],
                # Reasoning models can consume a small token budget before
                # producing assistant-visible content.
                "max_tokens": 256,
                "temperature": 0,
                "stream": False,
            }
            if provider == "groq":
                body["reasoning_format"] = "hidden"
        response = await client.post(url, headers=headers, json=body)
        if not 200 <= response.status_code < 300:
            return (
                self._failure_category(response.status_code),
                is_model_error(response.status_code, response.text[:2000]),
            )
        try:
            generated = self._has_generated_content(provider, response.json())
        except ValueError:
            generated = False
        return (None if generated else self._failure_category(empty=True)), False

    async def _probe_one(
        self, client: httpx.AsyncClient, provider: str, model: str, key: str, base: str | None
    ) -> None:
        identity = self._key_identity(provider, model, base, key)
        try:
            category, model_missing = await self._generate_once(client, provider, model, key, base)
            if model_missing:
                replacement = await discover_model(client, base, key, {model})
                if replacement:
                    retry_category, _ = await self._generate_once(client, provider, replacement, key, base)
                    if retry_category is None:
                        remember_model(base, replacement)
                    category = retry_category
        except (httpx.HTTPError, asyncio.TimeoutError):
            category = self._failure_category()
        if category:
            self._block(identity, category)
        else:
            self._unblock(identity)
        self._pending.discard(identity)

    @staticmethod
    def _key_identity(provider: str, model: str, api_base: str | None, api_key: str) -> str:
        """Secret-free route identity used only for in-memory health tracking.

        The model is deliberately excluded: replacing a retired model must not
        make credentials that failed authentication look untested and healthy.
        """
        del model
        fingerprint = hashlib.sha256(api_key.encode("utf-8")).hexdigest()[:16]
        return f"{provider}:{api_base or ''}:{fingerprint}"

    async def record_failure(self, route: AdkModelRoute, error: Exception) -> None:
        """Advance failover after a runtime failure and quarantine bad routes.

        Permanent failures remove the broken credential/model and restart from
        the first remaining healthy provider. Transient failures advance one
        provider for the current retry chain without permanently degrading the
        preferred model for future successful requests.
        """
        category, benched = self._classify_runtime_error(error)
        async with self._lock:
            if benched:
                identity = self._key_identity(route.provider, route.model, route.api_base, route.api_key)
                self._block(identity, category)
                self._route_index = 0
                self._fast_route_index = 0
            else:
                # Move to the next healthy provider only because a real call
                # failed. Both cursors advance so either retry mode can escape
                # a temporarily unhealthy provider.
                self._route_index += 1
                self._fast_route_index += 1

    @staticmethod
    def _classify_runtime_error(error: Exception) -> tuple[str, bool]:
        """Return ``(category, bench this credential)`` for a runtime failure."""
        message = f"{type(error).__name__}: {error}".lower()
        rules: tuple[tuple[str, tuple[str, ...]], ...] = (
            ("authentication", ("401", "403", "unauthenticated", "invalid api key", "invalid authentication", "permission_denied")),
            ("credits", ("402", "insufficient credits")),
            ("model_or_endpoint", ("404", "model_not_found", "model not found", "decommissioned", "no endpoints found", "not supported")),
            ("rate_limited", ("429", "rate limit", "rate_limit", "resource_exhausted", "quota")),
            ("timeout_or_network", ("timeouterror", "timed out")),
        )
        for category, markers in rules:
            if any(
                re.search(rf"(?<!\d){marker}(?!\d)", message) if marker.isdigit() else marker in message
                for marker in markers
            ):
                return category, True
        return "provider_unavailable", False

    async def record_success(self, route: AdkModelRoute) -> None:
        """Mark a route healthy and restore primary preference for new turns."""
        async with self._lock:
            self._unblock(self._key_identity(route.provider, route.model, route.api_base, route.api_key))
            self._route_index = 0
            self._fast_route_index = 0

    def health_summary(self) -> dict[str, dict[str, object]]:
        """Return secret-free configured and currently usable route counts."""
        summary: dict[str, dict[str, int | str]] = {}
        for provider, model, raw_keys, base in self._providers():
            if provider == "openai":
                if base == settings.aiand_base_url:
                    label = "aiand"
                elif base == settings.nararouter_base_url:
                    label = "nararouter"
                elif base == settings.kimi_base_url:
                    label = "kimi"
                elif base and "api.cloudflare.com" in base:
                    label = "cloudflare"
                else:
                    label = "openai_compatible"
            else:
                label = provider
            keys = self._keys(raw_keys, provider)
            ready = sum(
                self._is_ready(self._key_identity(provider, model, base, key))
                for key in keys
            )
            route_identities = [self._key_identity(provider, model, base, key) for key in keys]
            failure_categories: dict[str, int] = {}
            for identity in route_identities:
                reason = self._blocked_reasons.get(identity)
                if reason:
                    failure_categories[reason] = failure_categories.get(reason, 0) + 1
            pending = any(identity in self._pending for identity in route_identities)
            if label in summary and not keys:
                continue
            summary[label] = {
                "status": "ready" if ready else ("checking" if pending else "unavailable" if keys else "not_configured"),
                "model": model,
                "configured_keys": len(keys),
                "ready_keys": ready,
                "validation": "generation" if self._credentials_probed else "pending",
                "failures": failure_categories,
            }
        return summary

    def reset_health(self) -> None:
        """Clear in-memory quarantine after configuration or deployment changes."""
        self._blocked_keys.clear()
        self._blocked_reasons.clear()
        self._pending.clear()
        self._retry_at.clear()
        self._failure_counts.clear()
        for task in (self._probe_task, self._recheck_task):
            if task and not task.done():
                task.cancel()
        self._probe_task = None
        self._recheck_task = None
        reset_resolved_models()
        self._route_index = 0
        self._fast_route_index = 0
        self._credentials_probed = False


adk_model_rotator = AdkModelRotator()
