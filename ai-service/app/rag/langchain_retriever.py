"""LangChain BaseRetriever adapter around the SQL-enforced pgvector retriever."""

from __future__ import annotations

import asyncio

from langchain_core.callbacks import (
    AsyncCallbackManagerForRetrieverRun,
    CallbackManagerForRetrieverRun,
)
from langchain_core.documents import Document
from langchain_core.retrievers import BaseRetriever

from app.rag.chunking import Audience
from app.rag.retriever import RetrievedChunk, retrieve


def _to_document(chunk: RetrievedChunk) -> Document:
    return Document(
        page_content=chunk.content,
        metadata={
            "id": chunk.id,
            "doc_id": chunk.doc_id,
            "source": chunk.source,
            "audience": chunk.audience,
            "heading": chunk.heading,
            "score": chunk.score,
        },
    )


class NakamaKBRetriever(BaseRetriever):
    """LangChain retriever enforcing audience isolation via SQL."""

    audience: Audience
    k: int = 6
    min_score: float | None = None

    def _get_relevant_documents(
        self,
        query: str,
        *,
        run_manager: CallbackManagerForRetrieverRun,
    ) -> list[Document]:
        del run_manager
        chunks = asyncio.run(
            retrieve(
                query,
                audience_filter=self.audience,
                k=self.k,
                min_score=self.min_score,
            )
        )
        return [_to_document(chunk) for chunk in chunks]

    async def _aget_relevant_documents(
        self,
        query: str,
        *,
        run_manager: AsyncCallbackManagerForRetrieverRun,
    ) -> list[Document]:
        del run_manager
        chunks = await retrieve(
            query,
            audience_filter=self.audience,
            k=self.k,
            min_score=self.min_score,
        )
        return [_to_document(chunk) for chunk in chunks]
