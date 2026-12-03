"""Decide whether a message asks for a picture to be made, edited, or discussed.

Only unambiguous requests take the direct image route. Everything else goes to
BossAgent, which has its own image tool, so declining here never removes the
ability to create an image; it only avoids drawing when the user wanted an
answer, code, or a multi-step task.
"""

from __future__ import annotations

import re
from typing import Literal

ImageIntent = Literal["generate", "edit"]

_POLITE = r"(?:(?:hey|hi|ok|okay|now|please|pls|kindly|just|can|could|would|will|you|i\s+want\s+you\s+to|i'd\s+like\s+you\s+to)[\s,]+)*"

# Questions and analysis are about an image; they do not request a new one.
_DISCUSSION_RE = re.compile(
    rf"^\s*{_POLITE}(?:describe|explain|analy[sz]e|identify|summari[sz]e|extract|read|transcribe|translate|solve|"
    r"compare|count|find|search|list|tell\s+me|what|what's|which|who|whose|where|when|why|how|is|are|does|do|did)\b",
    re.I,
)
# Code about images, or work with more than one deliverable.
_OTHER_TASK_RE = re.compile(
    r"\b(?:code|script|function|component|program|regex|sql|api|endpoint|dockerfile|docker|html|css|python|javascript|"
    r"typescript|react|algorithm|research|search|look\s+up|latest|current|today'?s|news|calculate|"
    r"then|and\s+(?:also\s+)?(?:write|explain|tell|give|list|describe|summari[sz]e|email|send|schedule))\b",
    re.I,
)
_EDIT_RE = re.compile(
    rf"^\s*{_POLITE}(?:edit|change|make|turn|convert|transform|remove|delete|erase|replace|swap|add|put|place|give|crop|"
    r"extend|recolou?r|colou?ri[sz]e|restyle|redraw|redesign|retouch|enhance|upscale|restore|combine|merge|blend|"
    r"blur|sharpen|brighten|darken|lighten)\b",
    re.I,
)
# "Turn this into notes" transforms the content, not the picture.
_TEXT_OUTPUT_RE = re.compile(
    r"\b(?:text|table|notes?|summary|quiz|flashcards?|list|report|csv|json|essay|captions?|descriptions?|"
    r"explanation|pdf|latex|markdown|spreadsheet|excel|document|email|story|poem|plan|answers?|questions?)\b",
    re.I,
)
_VISUAL_TARGET_RE = re.compile(
    r"\b(?:it|this|that|them|image|picture|photo|drawing|illustration|logo|poster|icon|banner|wallpaper|"
    r"background|foreground|sky|colou?rs?|style|lighting|version)\b",
    re.I,
)


def is_unambiguous_generation(message: str) -> bool:
    """Filter a keyword match down to messages whose only goal is a picture."""
    return not (_DISCUSSION_RE.search(message) or _OTHER_TASK_RE.search(message))


def classify_image_request(
    message: str,
    *,
    matched_generation: bool,
    has_image: bool,
    follows_generated_image: bool = False,
) -> ImageIntent | None:
    text = (message or "").strip()
    if has_image:
        if not text or _DISCUSSION_RE.search(text) or _TEXT_OUTPUT_RE.search(text):
            return None
        return "edit" if matched_generation or (_EDIT_RE.search(text) and not _OTHER_TASK_RE.search(text)) else None
    if matched_generation:
        return "generate"
    if (
        follows_generated_image
        and _EDIT_RE.search(text)
        and _VISUAL_TARGET_RE.search(text)
        and not _TEXT_OUTPUT_RE.search(text)
        and not _OTHER_TASK_RE.search(text)
    ):
        return "edit"
    return None
