"""Pydantic schemas for internal RAG search debug endpoint."""

from typing import Literal

from pydantic import BaseModel, Field


class RAGSearchRequest(BaseModel):
    """Input payload for POST /v1/rag/search."""

    query: str = Field(min_length=1, max_length=1000)
    audience: Literal["public", "auth"] = "public"
    k: int = Field(default=6, ge=1, le=20)
    min_score: float | None = Field(default=None, ge=-1.0, le=1.0)


class RAGChunkItem(BaseModel):
    """Single retrieved chunk returned by dev search."""

    id: str
    doc_id: str
    source: str
    audience: Literal["public", "auth"]
    heading: str | None = None
    content: str
    score: float


class RAGSearchResponse(BaseModel):
    """Response payload for POST /v1/rag/search."""

    audience: Literal["public", "auth"]
    count: int
    chunks: list[RAGChunkItem]
