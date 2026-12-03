import re
from typing import Optional

from beanie import PydanticObjectId

from src.models.document import Document, DocumentChunk
from src.models.workspace import Workspace
from src.services.rag.embeddings import embedding_service
from src.services.vector_store.factory import open_vector_store
from src.utils.logger import logger


_UNFILED = "__unfiled__"
_STOP_WORDS = frozenset(
    "about above after all and any are can could did does for from give has have how into its list make me "
    "more most not our please should show some tell that the their them then there these this those use was "
    "were what when where which who why will with would you your document documents file files pdf".split()
)


def _search_terms(query: str) -> list[str]:
    words = re.findall(r"\w{3,}", query.lower())
    return list(dict.fromkeys(word for word in words if word not in _STOP_WORDS))[:12]


class Retriever:
    def __init__(self, collection: str = "documents"):
        self.collection = collection

    async def retrieve(
        self,
        query: str,
        user_id: Optional[str] = None,
        workspace_id: Optional[str] = None,
        top_k: int = 5,
    ) -> list[dict]:
        if workspace_id and workspace_id != _UNFILED and user_id:
            workspace = await Workspace.get(workspace_id) if PydanticObjectId.is_valid(workspace_id) else None
            if not workspace or (workspace.user_id != user_id and user_id not in workspace.member_ids):
                return []

        query_embedding, model = await embedding_service.embed(query)

        filter_dict = None
        if user_id and not workspace_id:
            filter_dict = {"user_id": user_id}
        if workspace_id:
            filter_dict = {"workspace_id": workspace_id}
            # Every user has unfiled documents, so this scope alone is not private.
            if workspace_id == _UNFILED:
                filter_dict["user_id"] = user_id or "default"

        results: list[dict] = []
        if query_embedding:
            results = await (await open_vector_store()).search(
                collection=embedding_service.collection_for(self.collection, model),
                query_embedding=query_embedding,
                top_k=top_k,
                filter_dict=filter_dict,
            )
        if len(results) < top_k:
            # Covers documents indexed by another model, a wiped vector store,
            # and times when no embedding provider is available.
            seen = {(r["metadata"].get("document_id"), r["metadata"].get("chunk_index")) for r in results}
            for hit in await self._keyword_search(query, user_id, workspace_id, top_k):
                if (hit["metadata"]["document_id"], hit["metadata"]["chunk_index"]) not in seen:
                    results.append(hit)
            results = results[:top_k]

        logger.info(f"Retrieved {len(results)} results for query")
        return results

    async def _keyword_search(
        self, query: str, user_id: Optional[str], workspace_id: Optional[str], top_k: int
    ) -> list[dict]:
        terms = _search_terms(query)
        if not terms:
            return []
        scope: dict = {"user_id": user_id or "default"}
        if workspace_id:
            documents = {"workspace_id": workspace_id}
            if workspace_id == _UNFILED:
                documents = {"workspace_id": None, "user_id": user_id or "default"}
            ids = [str(doc.id) for doc in await Document.find(documents).limit(500).to_list()]
            scope = {"document_id": {"$in": ids}}
        pattern = "|".join(re.escape(term) for term in terms)
        chunks = await DocumentChunk.find(
            {**scope, "content": {"$regex": pattern, "$options": "i"}}
        ).limit(400).to_list()

        scored = []
        for chunk in chunks:
            text = chunk.content.lower()
            counts = [text.count(term) for term in terms]
            coverage = sum(1 for count in counts if count) / len(terms)
            scored.append((coverage + min(sum(counts), 20) / 200, chunk))
        scored.sort(key=lambda item: item[0], reverse=True)
        return [
            {
                "id": f"{chunk.document_id}_{chunk.chunk_index}",
                "content": chunk.content,
                "metadata": {
                    "user_id": chunk.user_id,
                    "document_id": chunk.document_id,
                    "file_name": chunk.metadata.get("file_name", "Document"),
                    "chunk_index": chunk.chunk_index,
                    "page_number": chunk.page_number,
                    "section": chunk.section,
                },
                "score": min(score, 1.0),
            }
            for score, chunk in scored[:top_k]
        ]

    async def delete_document(self, document_id: str, chunk_count: int) -> None:
        ids = [f"{document_id}_{index}" for index in range(chunk_count)]
        if not ids:
            return
        for collection in (self.collection, *embedding_service.collections(self.collection)):
            await (await open_vector_store()).delete(collection, ids)

    async def store_document_chunks(
        self,
        chunks: list[dict],
        user_id: str,
        document_id: str,
        file_name: str,
        workspace_id: Optional[str] = None,
    ) -> None:
        texts = [c["content"] for c in chunks]
        embeddings = await embedding_service.embed_batch(texts)

        ids = [f"{document_id}_{c['chunk_index']}" for c in chunks]
        payloads = [
            {
                "content": c["content"],
                "user_id": user_id,
                "document_id": document_id,
                "file_name": file_name,
                "chunk_index": c["chunk_index"],
                "page_number": c.get("page_number"),
                "section": c.get("section"),
                "workspace_id": workspace_id or "__unfiled__",
            }
            for c in chunks
        ]

        for model in {model for _, model in embeddings if model}:
            rows = [
                (id_, vector, payload)
                for id_, (vector, source), payload in zip(ids, embeddings, payloads)
                if source == model
            ]
            await (await open_vector_store()).store_embeddings(
                collection=embedding_service.collection_for(self.collection, model),
                ids=[row[0] for row in rows],
                embeddings=[row[1] for row in rows],
                payloads=[row[2] for row in rows],
            )

        logger.info(f"Embedded {sum(1 for _, model in embeddings if model)}/{len(chunks)} chunks for a document")


_retriever: Optional[Retriever] = None


def get_retriever() -> Retriever:
    global _retriever
    if _retriever is None:
        _retriever = Retriever()
    return _retriever
