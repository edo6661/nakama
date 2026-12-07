"""Audience-filtered pgvector retriever for Nakama HRIS knowledge chunks."""

from __future__ import annotations

from dataclasses import dataclass

import psycopg

from app.config import Settings, get_settings
from app.llm import AIUnavailableError, GeminiService, get_gemini_service
from app.rag.chunking import Audience
from app.rag.db import format_vector_literal


@dataclass(frozen=True)
class RetrievedChunk:
    """Single retrieved knowledge chunk with cosine similarity score."""

    id: str
    doc_id: str
    source: str
    audience: Audience
    heading: str | None
    content: str
    score: float


def _allowed_audiences(audience_filter: Audience) -> list[str]:
    if audience_filter == "public":
        return ["public"]
    if audience_filter == "auth":
        return ["public", "auth"]
    raise ValueError(f"Unsupported audience filter: {audience_filter}")


async def retrieve(
    query: str,
    *,
    audience_filter: Audience,
    k: int | None = None,
    min_score: float | None = None,
    settings: Settings | None = None,
    service: GeminiService | None = None,
) -> list[RetrievedChunk]:
    """Embed query and retrieve top-k chunks enforcing audience isolation in SQL."""
    cleaned_query = query.strip()
    if not cleaned_query:
        return []

    allowed = _allowed_audiences(audience_filter)
    cfg = settings or get_settings()
    db_url = cfg.ai_database_url.strip()
    if not db_url:
        raise AIUnavailableError("AI_DATABASE_URL is not configured")

    top_k = k if k is not None else cfg.ai_rag_top_k
    if top_k < 1:
        return []
    threshold = cfg.ai_rag_min_score if min_score is None else min_score

    gemini = service or get_gemini_service()
    query_vec = await gemini.embed_query(cleaned_query)
    if len(query_vec) != cfg.ai_embedding_dim:
        raise AIUnavailableError(
            f"Query embedding dimension mismatch (expected {cfg.ai_embedding_dim})"
        )

    vec_literal = format_vector_literal(query_vec)
    # oversample inner HNSW limit so SQL audience filter never starves public-only queries
    candidate_limit = max(top_k * 4, 24)

    async with await psycopg.AsyncConnection.connect(db_url) as conn, conn.cursor() as cur:
        await cur.execute(
            """
            WITH ranked AS (
                SELECT
                    id::text AS id,
                    doc_id,
                    source,
                    audience,
                    heading,
                    content,
                    1.0 - (embedding <=> %s::vector) AS score
                FROM kb_chunks
                WHERE audience = ANY(%s)
                ORDER BY embedding <=> %s::vector ASC
                LIMIT %s
            )
            SELECT id, doc_id, source, audience, heading, content, score
            FROM ranked
            WHERE score >= %s
            ORDER BY score DESC
            LIMIT %s
            """,
            (vec_literal, allowed, vec_literal, candidate_limit, threshold, top_k),
        )
        rows = await cur.fetchall()

    results: list[RetrievedChunk] = []
    for row_id, doc_id, source, row_audience, heading, content, score in rows:
        aud: Audience = "auth" if str(row_audience) == "auth" else "public"
        results.append(
            RetrievedChunk(
                id=str(row_id),
                doc_id=str(doc_id),
                source=str(source),
                audience=aud,
                heading=str(heading) if heading is not None else None,
                content=str(content),
                score=round(float(score), 6),
            )
        )
    return results
