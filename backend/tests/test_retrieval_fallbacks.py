"""Document search and memory must keep working without an embedding provider."""

from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from src.config import Settings, settings
from src.services.memory.service import MemoryService
from src.services.rag import retriever as retriever_module
from src.services.rag.embeddings import EmbeddingService
from src.services.rag.retriever import Retriever, _search_terms
from src.services.vector_store.factory import InMemoryVectorStore


@pytest.fixture
def service(monkeypatch):
    monkeypatch.setattr(settings, "gemini_api_key", "g")
    monkeypatch.setattr(settings, "cloudflare_account_id", "a")
    monkeypatch.setattr(settings, "cloudflare_api_token", "t")
    monkeypatch.setattr(settings, "embedding_dimension", 2)
    return EmbeddingService()


def test_retired_embedding_model_from_the_environment_is_replaced():
    assert Settings.migrate_retired_embedding_model("text-embedding-004") == "gemini-embedding-2"
    assert Settings.migrate_retired_embedding_model("models/gemini-embedding-001") == "gemini-embedding-001"


@pytest.mark.asyncio
async def test_cloudflare_embeds_when_gemini_fails_and_gemini_is_not_retried_at_once(service):
    service._gemini = AsyncMock(side_effect=RuntimeError("404 model not found"))
    service._cloudflare = AsyncMock(return_value=[0.1, 0.2])

    results = await service.embed_batch(["one", "two", "three"])

    assert results == [([0.1, 0.2], service.fallback_model)] * 3
    service._gemini.assert_awaited_once()


@pytest.mark.asyncio
async def test_no_placeholder_vector_is_returned_when_every_provider_fails(service):
    service._gemini = AsyncMock(side_effect=RuntimeError("down"))
    service._cloudflare = AsyncMock(side_effect=RuntimeError("down"))
    assert await service.embed("text") == ([], "")


def test_each_model_gets_its_own_collection(service):
    names = service.collections("documents")
    assert len(set(names)) == 2
    assert all(len(name) <= 63 and "/" not in name and "@" not in name for name in names)


def test_search_terms_drop_filler_words():
    assert _search_terms("What does the document say about photosynthesis in plants?") == ["say", "photosynthesis", "plants"]


@pytest.mark.asyncio
async def test_retriever_uses_keywords_without_embeddings(monkeypatch):
    monkeypatch.setattr(retriever_module.embedding_service, "embed", AsyncMock(return_value=([], "")))
    hit = {"id": "d_0", "content": "Plants", "metadata": {"document_id": "d", "chunk_index": 0}, "score": 0.9}
    retriever = Retriever()
    retriever._keyword_search = AsyncMock(return_value=[hit])

    assert await retriever.retrieve("plants", user_id="u") == [hit]


@pytest.mark.asyncio
async def test_unfiled_search_stays_private_to_the_user(monkeypatch):
    store = InMemoryVectorStore()
    monkeypatch.setattr(retriever_module, "open_vector_store", AsyncMock(return_value=store))
    monkeypatch.setattr(retriever_module.embedding_service, "embed", AsyncMock(return_value=([1.0], "m")))
    monkeypatch.setattr(retriever_module.embedding_service, "embed_batch", AsyncMock(return_value=[([1.0], "m")]))
    retriever = Retriever()
    retriever._keyword_search = AsyncMock(return_value=[])
    chunk = [{"content": "secret", "chunk_index": 0}]
    await retriever.store_document_chunks(chunk, "alice", "doc-a", "a.txt")
    await retriever.store_document_chunks(chunk, "bob", "doc-b", "b.txt")

    results = await retriever.retrieve("secret", user_id="bob", workspace_id="__unfiled__")

    assert [item["metadata"]["document_id"] for item in results] == ["doc-b"]


@pytest.mark.asyncio
async def test_memory_context_falls_back_to_saved_memories():
    memory = MemoryService()
    memory.search = AsyncMock(return_value=[])
    memory.is_enabled = AsyncMock(return_value=True)
    memory.list_items = AsyncMock(return_value=[
        SimpleNamespace(content="Prefers short answers", category="communication", confidence=0.9)
    ])
    assert "Prefers short answers" in await memory.build_context("user", "hello")
