"""Action tools the ADK BossAgent can call directly.

Transferring control through manager -> division -> specialist costs several
model round trips. These tools let the boss act in one step: create an image,
or consult several specialists in parallel and keep control of the answer.
"""

from __future__ import annotations

import asyncio
import re

from google.adk.tools import FunctionTool, ToolContext

from src.adk.tools import _tool_user_id, find_user_access_token
from src.utils.logger import logger

MAX_IMAGES_PER_TURN = 4
MAX_CONSULTED_SPECIALISTS = 4
SPECIALIST_TIMEOUT_SECONDS = 55
_MAX_SPECIALIST_OUTPUT_CHARS = 6_000
_IMAGE_SIZES = {"square": "1024x1024", "landscape": "1344x768", "portrait": "768x1344"}

# Core specialists advertised to the model. Any registered agent can still be
# reached by describing its expertise.
SPECIALIST_GUIDE = (
    "research (live web search with sources), coding, data_analysis, engineer, architect, hacker (security), doctor, pharmacologist, finance, "
    "accountant, economics, notes, quiz, planner, cooking, music, fitness, art"
)


async def generate_image(prompt: str, tool_context: ToolContext, shape: str = "square") -> dict:
    """Create a picture and show it to the user in the chat.

    Call this whenever the user wants an image, logo, poster, illustration, or
    other artwork. The finished picture is attached to the reply automatically.

    Args:
        prompt: Complete visual description: subject, style, colours, composition, any exact text.
        shape: One of "square", "landscape", or "portrait".
    """
    generated = list(tool_context.state.get("generated_images") or [])
    if len(generated) >= MAX_IMAGES_PER_TURN:
        return {"status": "error", "message": f"Limit of {MAX_IMAGES_PER_TURN} images per request reached."}

    from src.services.image_generation import generate_and_store_image

    user_id = _tool_user_id(tool_context)
    try:
        image = await generate_and_store_image(
            prompt=prompt,
            user_id=user_id,
            workspace_id=tool_context.state.get("workspace_id"),
            size=_IMAGE_SIZES.get((shape or "").strip().lower(), _IMAGE_SIZES["square"]),
        )
    except Exception as exc:
        logger.warning("ADK image tool failed: %s", str(exc)[:500])
        return {"status": "error", "message": "The image could not be created. Tell the user it failed; do not claim success."}

    tool_context.state["generated_images"] = [*generated, image.download_url]
    alt = re.sub(r"[\[\]\n]+", " ", prompt).strip()[:80] or "Generated image"
    return {
        "status": "success",
        "image_markdown": f"![{alt}]({image.download_url})",
        "message": "The image is already attached to your reply. Describe it in one short sentence and do not repeat the link.",
    }


def _resolve_specialist(name: str) -> str | None:
    """Map a model-supplied name or topic to a registered agent ID."""
    from src.agents.registry import AgentRegistry

    clean = (name or "").strip()
    normalized = re.sub(r"[\s\-]+", "_", clean.casefold())
    normalized = re.sub(r"_(?:agent|specialist|expert)$", "", normalized)
    for metadata in AgentRegistry.get_all_metadata():
        if normalized and normalized in {
            re.sub(r"[\s\-]+", "_", metadata.id.casefold()),
            re.sub(r"_agent$", "", re.sub(r"[\s\-]+", "_", metadata.name.casefold())),
        }:
            return metadata.id
    matches = AgentRegistry.search(clean) if len(clean) >= 4 else []
    return matches[0]["id"] if matches else None


async def consult_specialists(specialists: list[str], task: str, tool_context: ToolContext) -> dict:
    """Ask one to four expert agents to work on a task in parallel and return their findings.

    Use "research" for anything current, external, or needing sources. Use other
    experts for domain depth or several independent viewpoints.
    You stay in control: combine the reports into your own final answer.

    Args:
        specialists: Agent names, for example ["research"], ["coding", "hacker"], or ["research", "finance"].
        task: Self-contained instructions with all context the experts need; they cannot see the chat.
    """
    from src.adk.runner import execute_adk_specialists_batch

    resolved: list[str] = []
    unknown: list[str] = []
    for name in specialists or []:
        agent_id = _resolve_specialist(str(name))
        if agent_id is None:
            unknown.append(str(name))
        elif agent_id not in resolved:
            resolved.append(agent_id)
    resolved = resolved[:MAX_CONSULTED_SPECIALISTS]
    if not resolved:
        return {"status": "error", "message": f"No matching specialist. Choose from: {SPECIALIST_GUIDE}."}

    user_id = _tool_user_id(tool_context)
    context = {
        "user_id": user_id,
        "workspace_id": tool_context.state.get("workspace_id"),
        "google_access_token": "",
    }
    if any(agent_id in {"calendar", "contacts", "drive", "gmail", "tasks"} for agent_id in resolved):
        context["google_access_token"] = await find_user_access_token(user_id) or ""

    async def run(agent_id: str) -> dict:
        try:
            async with asyncio.timeout(SPECIALIST_TIMEOUT_SECONDS):
                [result] = await execute_adk_specialists_batch(
                    [{"agent_id": agent_id, "prompt": task, "context": dict(context)}], user_id=user_id
                )
        except TimeoutError:
            return {"specialist": agent_id, "status": "error", "report": "Timed out."}
        if not result.get("success") or not str(result.get("output") or "").strip():
            return {"specialist": agent_id, "status": "error", "report": "This specialist could not complete the task."}
        return {
            "specialist": agent_id,
            "status": "success",
            "report": str(result["output"])[:_MAX_SPECIALIST_OUTPUT_CHARS],
            "citations": [
                {"title": str(c.get("file_name") or c.get("title") or c["url"]), "url": str(c["url"])}
                for c in (result.get("citations") or [])
                if isinstance(c, dict) and str(c.get("url") or "").startswith(("http://", "https://"))
            ],
        }

    reports = await asyncio.gather(*(run(agent_id) for agent_id in resolved))
    response: dict = {
        "status": "success" if any(r["status"] == "success" for r in reports) else "error",
        "reports": list(reports),
    }
    if unknown:
        response["unknown_specialists"] = unknown
    return response


generate_image_tool = FunctionTool(func=generate_image)
consult_specialists_tool = FunctionTool(func=consult_specialists)
