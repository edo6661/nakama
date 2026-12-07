"""PostgreSQL / pgvector helpers for the knowledge base."""

from __future__ import annotations

import re
from collections.abc import Sequence

import psycopg
from psycopg.rows import TupleRow

_VECTOR_DIM_RE = re.compile(r"^vector\((\d+)\)$")


def format_vector_literal(vec: Sequence[float]) -> str:
    """Format a float embedding vector as a pgvector literal string."""
    return "[" + ",".join(f"{val:.8f}" for val in vec) + "]"


def verify_kb_schema_sync(conn: psycopg.Connection[TupleRow], expected_dim: int) -> None:
    """Verify kb_chunks exists and its embedding dimension matches AI_EMBEDDING_DIM."""
    with conn.cursor() as cur:
        cur.execute("SELECT to_regclass('public.kb_chunks')")
        table_row = cur.fetchone()
        if table_row is None or table_row[0] is None:
            raise RuntimeError(
                "Table 'kb_chunks' does not exist; run 'make migrate-up' before ingesting"
            )

        cur.execute(
            """
            SELECT format_type(a.atttypid, a.atttypmod)
            FROM pg_attribute a
            JOIN pg_class c ON c.oid = a.attrelid
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public'
              AND c.relname = 'kb_chunks'
              AND a.attname = 'embedding'
              AND NOT a.attisdropped
            """
        )
        dim_row = cur.fetchone()
        if dim_row is None or not isinstance(dim_row[0], str):
            raise RuntimeError("Column 'kb_chunks.embedding' metadata could not be read")

        match = _VECTOR_DIM_RE.match(dim_row[0].strip())
        if not match:
            raise RuntimeError(f"Unexpected type for kb_chunks.embedding: {dim_row[0]}")

        db_dim = int(match.group(1))
        if db_dim != expected_dim:
            raise RuntimeError(
                f"Vector dimension mismatch: kb_chunks.embedding is vector({db_dim}) "
                f"but AI_EMBEDDING_DIM={expected_dim}"
            )
