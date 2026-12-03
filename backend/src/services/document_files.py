"""Read stored document bytes, including after the local disk was wiped.

Render's filesystem is ephemeral: uploads vanish on every deploy. The MongoDB
copy is then the only one left, so callers must not rely on ``file_path``.
"""

from __future__ import annotations

import asyncio
import base64
import binascii
from pathlib import Path

from src.models.document import Document


async def load_document_bytes(doc: Document) -> bytes | None:
    if doc.file_path:
        path = Path(doc.file_path)
        if await asyncio.to_thread(path.is_file):
            return await asyncio.to_thread(path.read_bytes)
    if doc.file_data_base64:
        try:
            return base64.b64decode(doc.file_data_base64)
        except (binascii.Error, ValueError):
            return None
    return None
