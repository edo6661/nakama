"""Idempotent knowledge base ingestion CLI (python -m app.rag.ingest)."""

from __future__ import annotations

import argparse
import asyncio
import json
import logging
import sys
from collections.abc import Sequence
from dataclasses import asdict, dataclass
from pathlib import Path

import psycopg

from app.config import Settings, get_settings
from app.llm import GeminiService, get_gemini_service
from app.logging_config import configure_logging
from app.rag.chunking import KnowledgeChunk, load_knowledge_chunks
from app.rag.db import format_vector_literal, verify_kb_schema_sync

logger = logging.getLogger("ai_service.rag.ingest")


@dataclass(frozen=True)
class IngestStats:
    """Summary counters produced by an ingestion run."""

    docs: int
    total_chunks: int
    planned_embed: int
    embedded: int
    skipped_unchanged: int
    deleted: int
    dry_run: bool


def _resolve_knowledge_dir(settings: Settings, override: Path | None) -> Path:
    candidate = override or Path(settings.ai_rag_knowledge_dir)
    if candidate.is_absolute():
        return candidate
    service_root = Path(__file__).resolve().parents[2]
    return (service_root / candidate).resolve()


async def ingest_knowledge(
    settings: Settings,
    *,
    knowledge_dir: Path | None = None,
    batch_size: int = 16,
    dry_run: bool = False,
    service: GeminiService | None = None,
) -> IngestStats:
    """Parse curated Markdown docs, embed changed/new chunks, and upsert idempotently."""
    settings.validate_startup_safety()
    if batch_size < 1 or batch_size > 100:
        raise ValueError("batch_size must be between 1 and 100")

    resolved_dir = _resolve_knowledge_dir(settings, knowledge_dir)
    doc_count, chunks = load_knowledge_chunks(resolved_dir)

    db_url = settings.effective_ingest_database_url
    if not db_url:
        raise RuntimeError(
            "AI_DATABASE_URL (or AI_INGEST_DATABASE_URL) is required for knowledge ingestion"
        )

    with psycopg.connect(db_url) as conn:
        verify_kb_schema_sync(conn, settings.ai_embedding_dim)
        with conn.cursor() as cur:
            cur.execute("SELECT id::text, doc_id, content_hash FROM kb_chunks")
            existing_rows = cur.fetchall()

    existing_by_key: dict[tuple[str, str], str] = {
        (str(doc_id), str(content_hash)): str(row_id)
        for row_id, doc_id, content_hash in existing_rows
    }
    current_keys: set[tuple[str, str]] = {(c.doc_id, c.content_hash) for c in chunks}

    to_embed: list[KnowledgeChunk] = [
        c for c in chunks if (c.doc_id, c.content_hash) not in existing_by_key
    ]
    stale_ids: list[str] = [
        row_id for key, row_id in existing_by_key.items() if key not in current_keys
    ]
    skipped_unchanged = len(chunks) - len(to_embed)

    if dry_run:
        stats = IngestStats(
            docs=doc_count,
            total_chunks=len(chunks),
            planned_embed=len(to_embed),
            embedded=0,
            skipped_unchanged=skipped_unchanged,
            deleted=len(stale_ids),
            dry_run=True,
        )
        logger.info("rag dry-run completed", extra={"event": "rag_ingest_dry_run", **asdict(stats)})
        return stats

    if to_embed and not settings.ai_fake_llm and not settings.llm_configured:
        raise RuntimeError(
            "GEMINI_API_KEY is missing; set GEMINI_API_KEY (or AI_FAKE_LLM=true for dev stub) "
            "before ingesting new or changed chunks"
        )

    gemini = service or get_gemini_service()
    vectors: list[list[float]] = []
    # embed all new/changed chunks before mutating Postgres so failed runs leave DB untouched
    for start in range(0, len(to_embed), batch_size):
        batch = to_embed[start : start + batch_size]
        batch_vectors = await gemini.embed_texts(
            [c.content for c in batch],
            task_type="RETRIEVAL_DOCUMENT",
        )
        if len(batch_vectors) != len(batch) or any(
            len(v) != settings.ai_embedding_dim for v in batch_vectors
        ):
            raise RuntimeError(
                f"Embedding dimension mismatch; expected {settings.ai_embedding_dim}"
            )
        vectors.extend(batch_vectors)

    if to_embed or stale_ids:
        with psycopg.connect(db_url) as conn, conn.transaction(), conn.cursor() as cur:
            if stale_ids:
                cur.execute(
                    "DELETE FROM kb_chunks WHERE id = ANY(%s::uuid[])",
                    (stale_ids,),
                )
            for chunk, vec in zip(to_embed, vectors, strict=True):
                cur.execute(
                    """
                    INSERT INTO kb_chunks (
                        doc_id, source, audience, lang, heading, content,
                        content_hash, embedding, token_count
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s::vector, %s)
                    ON CONFLICT (doc_id, content_hash) DO UPDATE SET
                        source = EXCLUDED.source,
                        audience = EXCLUDED.audience,
                        lang = EXCLUDED.lang,
                        heading = EXCLUDED.heading,
                        content = EXCLUDED.content,
                        embedding = EXCLUDED.embedding,
                        token_count = EXCLUDED.token_count,
                        updated_at = NOW()
                    """,
                    (
                        chunk.doc_id,
                        chunk.source,
                        chunk.audience,
                        chunk.lang,
                        chunk.heading,
                        chunk.content,
                        chunk.content_hash,
                        format_vector_literal(vec),
                        chunk.token_count,
                    ),
                )

    stats = IngestStats(
        docs=doc_count,
        total_chunks=len(chunks),
        planned_embed=len(to_embed),
        embedded=len(to_embed),
        skipped_unchanged=skipped_unchanged,
        deleted=len(stale_ids),
        dry_run=False,
    )
    logger.info("rag ingest completed", extra={"event": "rag_ingest", **asdict(stats)})
    return stats


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Ingest curated Markdown knowledge docs into PostgreSQL pgvector."
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Parse docs and compute chunk plan without calling embeddings or modifying DB.",
    )
    parser.add_argument(
        "--knowledge-dir",
        type=Path,
        default=None,
        help="Optional path to knowledge directory (defaults to AI_RAG_KNOWLEDGE_DIR).",
    )
    parser.add_argument(
        "--batch-size",
        type=int,
        default=16,
        help="Number of chunks per embedding batch (1-100).",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entrypoint for knowledge base ingestion."""
    args = _build_parser().parse_args(list(argv) if argv is not None else None)
    settings = get_settings()
    configure_logging(settings.log_level)

    try:
        stats = asyncio.run(
            ingest_knowledge(
                settings,
                knowledge_dir=args.knowledge_dir,
                batch_size=args.batch_size,
                dry_run=args.dry_run,
            )
        )
    except Exception as exc:
        print(f"ingest failed: {exc}", file=sys.stderr)
        return 1

    print(json.dumps(asdict(stats)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
