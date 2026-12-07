-- global knowledge base chunks for RAG (no company_id; never store tenant or employee PII)
CREATE EXTENSION IF NOT EXISTS vector;

-- embedding dimension must match AI_EMBEDDING_DIM (default 768)
CREATE TABLE kb_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    doc_id TEXT NOT NULL,
    source TEXT NOT NULL,
    audience VARCHAR(10) NOT NULL CHECK (audience IN ('public', 'auth')),
    lang VARCHAR(5) NOT NULL DEFAULT 'en',
    heading TEXT,
    content TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    embedding vector(768) NOT NULL,
    token_count INT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_kb_chunks_doc_hash UNIQUE (doc_id, content_hash)
);

CREATE INDEX idx_kb_chunks_audience ON kb_chunks (audience);

CREATE INDEX idx_kb_chunks_embedding_cosine
    ON kb_chunks USING hnsw (embedding vector_cosine_ops);
