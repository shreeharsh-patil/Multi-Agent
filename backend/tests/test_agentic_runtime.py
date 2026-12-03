"""End-to-end behaviour of provider recovery, action tools, images, and vision."""

import asyncio
import base64
import io
import json
from types import SimpleNamespace

import httpx
import pytest
from google.adk.models import BaseLlm, LlmResponse
from google.genai import types
from PIL import Image

from src.adk import action_tools, runner
from src.api.routes import _chat_quality as quality
from src.config import Settings, split_cloudflare_credentials, split_provider_keys
from src.orchestrator.image_intent import classify_image_request
from src.orchestrator.router import AgentRouter
from src.services import image_generation as images
from src.services.llm import adk_model_rotator as rotator_module
from src.services.llm import model_catalog
from src.services.llm.adk_model_rotator import AdkModelRoute, AdkModelRotator
from src.services.llm.openai_compat import OpenAICompatibleProvider, ReasoningFilter, strip_reasoning
from src.services.llm.rotator import RotatingProvider


def _png(size=(900, 600)) -> bytes:
    output = io.BytesIO()
    Image.new("RGB", size, "navy").save(output, format="PNG")
    return output.getvalue()


# ── Credentials and settings ────────────────────────────────────────────────


def test_keys_split_with_or_without_separators():
    assert split_provider_keys("gsk_a1gsk_b2, gsk_c3", "groq") == ["gsk_a1", "gsk_b2", "gsk_c3"]
    assert split_provider_keys("one, two\nthree") == ["one", "two", "three"]


def test_one_cloudflare_account_uses_every_token():
    assert split_cloudflare_credentials("acct", "t1,t2") == [("acct", "t1"), ("acct", "t2")]
    assert split_cloudflare_credentials("a1,a2", "t1,t2") == [("a1", "t1"), ("a2", "t2")]
    assert split_cloudflare_credentials("a1", "") == []


def test_retired_hosted_settings_are_repaired():
    configured = Settings(
        _env_file=None, debug=True, secret_key="diagnostic-secret-key",
        openrouter_base_url="https://api.openrouter.ai/api/v1",
        nararouter_model="auto/bynara", aiand_model="qwen/qwen3.6-27b",
    )
    assert configured.openrouter_base_url == "https://openrouter.ai/api/v1"
    assert configured.nararouter_model == "glm-5.3-flash-free"
    assert configured.aiand_model == "qwen/qwen3.8-27b"


# ── Provider recovery ───────────────────────────────────────────────────────

BASE = "https://openrouter.ai/api/v1"


@pytest.fixture
def make_rotator(monkeypatch):
    created = []

    def build(providers, handler):
        rotator = AdkModelRotator()
        monkeypatch.setattr(rotator, "_providers", lambda fast=False: [
            (p, model_catalog.resolved_model(b, m), k, b) for p, m, k, b in providers
        ])
        monkeypatch.setattr(
            rotator, "_probe_client", lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler))
        )
        created.append(rotator)
        return rotator

    yield build
    model_catalog.reset_resolved_models()


def _ok(_request=None):
    return httpx.Response(200, json={"choices": [{"message": {"content": "OK"}}]})


@pytest.mark.asyncio
async def test_retired_model_is_replaced_from_the_live_catalogue(make_rotator):
    def handler(request):
        if request.url.path.endswith("/models"):
            return httpx.Response(200, json={"data": [{"id": "paid/expensive"}, {"id": "z-ai/glm-5.3:free"}]})
        if json.loads(request.content)["model"] == "gone/model":
            return httpx.Response(404, json={"error": "No endpoints found"})
        return _ok()

    rotator = make_rotator([("openrouter", "gone/model", "k1", BASE)], handler)
    route = await rotator.next_route()
    assert route.model == "z-ai/glm-5.3:free"


@pytest.mark.asyncio
async def test_catalogue_never_selects_an_unlisted_paid_model(make_rotator):
    def handler(request):
        if request.url.path.endswith("/models"):
            return httpx.Response(200, json={"data": [{"id": "paid/expensive"}]})
        return httpx.Response(404, json={"error": "model_not_found"})

    rotator = make_rotator([("openrouter", "gone/model", "k1", BASE)], handler)
    with pytest.raises(Exception):
        await rotator.next_route()
    assert rotator.health_summary()["openrouter"]["failures"] == {"model_or_endpoint": 1}


@pytest.mark.asyncio
async def test_boot_time_outage_does_not_remove_a_provider_forever(make_rotator):
    healthy = False

    def handler(_request):
        return _ok() if healthy else httpx.Response(503)

    rotator = make_rotator([("openrouter", "m", "k1", BASE)], handler)
    with pytest.raises(Exception):
        await rotator.next_route()
    healthy = True
    assert (await rotator.next_route()).api_key == "k1"


@pytest.mark.asyncio
async def test_rejected_key_stays_benched_during_forced_recheck(make_rotator):
    calls = 0

    def handler(_request):
        nonlocal calls
        calls += 1
        return httpx.Response(401)

    rotator = make_rotator([("openrouter", "m", "bad", BASE)], handler)
    for _ in range(3):
        with pytest.raises(Exception):
            await rotator.next_route()
    assert calls == 1


@pytest.mark.asyncio
async def test_first_answer_does_not_wait_for_the_slowest_key(make_rotator, monkeypatch):
    monkeypatch.setattr(rotator_module, "_PREFERRED_ROUTE_GRACE_SECONDS", 0.05)

    async def handler(request):
        if "slow" in request.headers["authorization"]:
            await asyncio.sleep(30)
        return _ok()

    rotator = make_rotator([("mistral", "m", "slow", "https://slow.test/v1"), ("groq", "m", "fast", BASE)], handler)
    async with asyncio.timeout(5):
        route = await rotator.next_route()
    assert route.provider == "groq"
    assert rotator.health_summary()["mistral"]["status"] == "checking"
    rotator.reset_health()


def test_cloudflare_credentials_add_a_chat_route(monkeypatch):
    monkeypatch.setattr(rotator_module.settings, "cloudflare_account_id", "acct")
    monkeypatch.setattr(rotator_module.settings, "cloudflare_api_token", "t1,t2")
    routes = [item for item in AdkModelRotator()._providers() if item[3] and "cloudflare" in item[3]]
    assert routes == [(
        "openai", "@cf/qwen/qwen3.8-27b", "t1,t2", "https://api.cloudflare.com/client/v4/accounts/acct/ai/v1"
    )]


# ── Reasoning text and vision ───────────────────────────────────────────────


def test_reasoning_is_hidden_from_answers():
    assert strip_reasoning("<think>secret</think>\n\nAnswer") == "Answer"
    stream = ReasoningFilter()
    assert "".join(stream.feed(p) for p in ["<th", "ink>sec", "ret</thi", "nk>\nAn", "swer"]) + stream.flush() == "Answer"
    plain = ReasoningFilter()
    assert "".join(plain.feed(p) for p in ["<", "b>bold</b>"]) + plain.flush() == "<b>bold</b>"


@pytest.mark.asyncio
async def test_vision_uses_only_providers_that_can_see():
    async def create(**kwargs):
        create.kwargs = kwargs
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content="A red car"))])

    blind = OpenAICompatibleProvider("Groq", "gsk_x", "text-model", "https://groq.test")
    seeing = OpenAICompatibleProvider("Cloudflare", "t", "m", "https://cf.test", vision_model="@cf/vision")
    seeing.clients = [("t", SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create))))]
    seeing._init_clients = lambda: None
    result = await RotatingProvider([blind, seeing]).generate_multimodal("What is this?", b"img", "image/jpeg")
    assert result == "A red car"
    assert create.kwargs["model"] == "@cf/vision"
    url = create.kwargs["messages"][0]["content"][1]["image_url"]["url"]
    assert url == "data:image/jpeg;base64," + base64.b64encode(b"img").decode()


# ── Cloudflare image generation ─────────────────────────────────────────────


@pytest.fixture
def cloudflare(monkeypatch):
    """Record Workers AI calls; ``respond`` decides each result."""
    calls = []
    state = SimpleNamespace(calls=calls, respond=lambda model, token: 200)
    real_client = httpx.AsyncClient

    def handler(request):
        model = request.url.path.split("/ai/run/")[1]
        token = request.headers["authorization"].removeprefix("Bearer ")
        calls.append(SimpleNamespace(model=model, token=token, request=request))
        status = state.respond(model, token)
        if status != 200:
            return httpx.Response(status, json={"errors": [{"message": "nope"}]})
        return httpx.Response(200, json={"result": {"image": base64.b64encode(_png()).decode()}})

    monkeypatch.setattr(
        images.httpx, "AsyncClient",
        lambda **kw: real_client(transport=httpx.MockTransport(handler)),
    )
    state.service = images.ImageGenerationService()
    state.service.key_pairs = [("acct", "t1"), ("acct", "t2")]
    return state


@pytest.mark.asyncio
async def test_flux_schnell_payload_matches_its_strict_schema(cloudflare):
    await cloudflare.service.generate_image("x" * 3000, model=images.MODEL_FLUX_1_SCHNELL, width=1344, height=768)
    payload = json.loads(cloudflare.calls[0].request.content)
    assert set(payload) == {"prompt", "steps"}
    assert len(payload["prompt"]) == 2048
    assert payload["steps"] <= 8


@pytest.mark.asyncio
async def test_exhausted_token_is_skipped_for_other_models(cloudflare):
    cloudflare.respond = lambda model, token: 429 if token == "t1" else (500 if "klein-9b" in model else 200)
    result = await cloudflare.service.generate_image("a boat", allow_public_fallback=False)
    assert result["model"] == images.MODEL_FLUX_2_KLEIN_4B
    assert [call.token for call in cloudflare.calls] == ["t1", "t2", "t2"]


@pytest.mark.asyncio
async def test_edit_sends_a_resized_reference_and_never_drops_it(cloudflare):
    cloudflare.respond = lambda model, token: 500
    with pytest.raises(RuntimeError):
        await cloudflare.service.generate_image("make it night", input_images=[_png()])
    assert {call.model for call in cloudflare.calls} == set(images._EDIT_MODELS)
    body = cloudflare.calls[0].request.content
    assert b'name="input_image_0"' in body
    start = body.index(b"\x89PNG")
    with Image.open(io.BytesIO(body[start:])) as reference:
        assert max(reference.size) < 512


@pytest.mark.parametrize(("prompt", "size"), [
    ("a desktop wallpaper of Goa", "1344x768"),
    ("a movie poster", "768x1344"),
    ("a cat 800x600", "800x600"),
    ("a cat", "1024x1024"),
])
def test_image_shape_follows_the_request(prompt, size):
    assert images.infer_image_size(prompt) == size


# ── Image intent ────────────────────────────────────────────────────────────


@pytest.mark.parametrize(("message", "has_image", "follows", "expected"), [
    ("Generate an image of a drone", False, False, "generate"),
    ("Write Python code to generate images of charts", False, False, None),
    ("How do I create a logo for my cafe?", False, False, None),
    ("Research the latest iPhone and create a poster of it", False, False, None),
    ("Describe this picture of a dog", True, False, None),
    ("what is written in this image", True, False, None),
    ("make the background blue", True, False, "edit"),
    ("please turn this into a cartoon", True, False, "edit"),
    ("convert this into a table", True, False, None),
    ("make it darker", False, True, "edit"),
    ("make it darker", False, False, None),
    ("give me a summary of it", False, True, None),
])
def test_image_intent(message, has_image, follows, expected):
    matched = AgentRouter().route(message) == "image"
    assert classify_image_request(
        message, matched_generation=matched, has_image=has_image, follows_generated_image=follows
    ) == expected


# ── Verification guard ──────────────────────────────────────────────────────


@pytest.mark.parametrize(("message", "required"), [
    ("What is 23*19?", False),
    ("What is recursion?", False),
    ("What is HTTP?", False),
    ("What is PCCE Goa?", True),
    ("Who is Satya Nadella?", True),
    ("latest news on AI", True),
])
def test_only_external_facts_need_web_evidence(message, required):
    assert quality._requires_live_verification(message) is required


# ── ADK tool loop ───────────────────────────────────────────────────────────


class ScriptedLlm(BaseLlm):
    """Replays model turns so the real ADK runner executes the real tools."""

    turns: list = []

    async def generate_content_async(self, llm_request, stream=False):
        yield LlmResponse(content=types.Content(role="model", parts=self.turns.pop(0)), partial=False)


def _call(name, **arguments):
    return types.Part(function_call=types.FunctionCall(id=f"call-{name}", name=name, args=arguments))


@pytest.fixture
def scripted_runner(monkeypatch):
    def script(*turns):
        model = ScriptedLlm(model="scripted", turns=list(turns))
        route = AdkModelRoute(provider="groq", model="scripted", api_key="k", api_base=BASE)

        async def next_route():
            return route

        async def no_grounding():
            return None

        runner.reset_adk_runner_cache()
        monkeypatch.setattr(runner, "use_adk", lambda: True)
        monkeypatch.setattr(runner, "_litellm_model", lambda _route: model)
        monkeypatch.setattr(rotator_module.adk_model_rotator, "next_route", next_route)
        monkeypatch.setattr(rotator_module.adk_model_rotator, "next_gemini_route", no_grounding)

    yield script
    runner.reset_adk_runner_cache()


@pytest.mark.asyncio
async def test_boss_creates_an_image_and_the_runtime_attaches_it(scripted_runner, monkeypatch):
    seen = {}

    async def fake_store(**kwargs):
        seen.update(kwargs)
        return SimpleNamespace(download_url="/api/documents/0123456789abcdef01234567/file")

    monkeypatch.setattr(images, "generate_and_store_image", fake_store)
    scripted_runner(
        [_call("generate_image", prompt="A lighthouse at dusk", shape="landscape")],
        [types.Part(text="Here is your lighthouse.")],
    )
    events = [e async for e in runner.process_message_stream("draw a lighthouse", "user-7", "conv-image", "ws-1")]
    kinds = [e["event"] for e in events]
    assert kinds.index("tool_call") < kinds.index("tool_result") < kinds.index("completed")
    call = next(e["data"] for e in events if e["event"] == "tool_call")
    assert (call["tool"], call["detail"]) == ("generate_image", "A lighthouse at dusk")
    # Identity and workspace come from the session, never from the model.
    assert (seen["user_id"], seen["workspace_id"], seen["size"]) == ("user-7", "ws-1", "1344x768")
    output = events[-1]["data"]["output"]
    assert output.startswith("Here is your lighthouse.")
    assert output.count("/api/documents/0123456789abcdef01234567/file") == 1


@pytest.mark.asyncio
async def test_failed_image_is_reported_as_a_failure(scripted_runner, monkeypatch):
    async def broken(**_kwargs):
        raise RuntimeError("All image providers failed")

    monkeypatch.setattr(images, "generate_and_store_image", broken)
    scripted_runner(
        [_call("generate_image", prompt="A lighthouse")],
        [types.Part(text="The image could not be created.")],
    )
    events = [e async for e in runner.process_message_stream("draw a lighthouse", "u", "conv-image-fail")]
    assert next(e["data"]["ok"] for e in events if e["event"] == "tool_result") is False
    assert "![" not in events[-1]["data"]["output"]


@pytest.mark.asyncio
async def test_boss_consults_specialists_in_parallel_with_citations(scripted_runner, monkeypatch):
    active = peak = 0

    async def fake_batch(tasks, user_id="default", max_concurrency=None):
        nonlocal active, peak
        active += 1
        peak = max(peak, active)
        await asyncio.sleep(0.05)
        active -= 1
        agent_id = tasks[0]["agent_id"]
        citations = [{"file_name": "Official", "url": "https://example.org/a"}] if agent_id == "research" else []
        return [{"agent_id": agent_id, "success": True, "output": f"{agent_id} report", "citations": citations}]

    monkeypatch.setattr(runner, "execute_adk_specialists_batch", fake_batch)
    scripted_runner(
        [_call("consult_specialists", specialists=["Research Agent", "finance"], task="Compare X and Y")],
        [types.Part(text="Combined answer.")],
    )
    result = await runner.process_message("compare", "u", "conv-consult")
    assert peak == 2
    assert result["output"] == "Combined answer."
    assert [c["url"] for c in result["citations"]] == ["https://example.org/a"]


@pytest.mark.asyncio
async def test_unknown_specialist_returns_guidance():
    context = SimpleNamespace(state={"user_id": "u"})
    result = await action_tools.consult_specialists(["zzqqxx"], "task", context)
    assert result["status"] == "error"
    assert "research" in result["message"]


@pytest.mark.asyncio
async def test_research_specialist_refuses_to_answer_without_sources(monkeypatch):
    from src.adk import tools
    from src.agents.research.agent import ResearchAgent

    async def no_results(*_args, **_kwargs):
        return "No live search results found"

    monkeypatch.setattr(tools, "web_search", no_results)
    result = await ResearchAgent().execute("Where is PCCE Goa?", {})
    assert result.success is False


def test_any_listed_agent_can_be_selected_whatever_the_message_is():
    from src.agents.init_agents import initialize_agents
    from src.api.routes.chat import _is_selectable_agent

    initialize_agents()
    for agent_id in (None, "auto", "image", "knowledge", "hacker", "python-developer", "custom_abc"):
        assert _is_selectable_agent(agent_id)
    assert not _is_selectable_agent("made-up-agent")
