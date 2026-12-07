# Nakama HRIS AI Service

Internal-only Python 3.12 sidecar providing Gemini LLM orchestration, structured output extraction, RAG retrieval, and LangGraph workflows behind the Go API gateway.

## Local Development

```bash
python -m venv .venv
source .venv/bin/activate  # or .venv\Scripts\activate on Windows
pip install -e ".[dev]"
uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload
```

## Lint & Typecheck

```bash
ruff check .
mypy app
```

## Endpoints

- `GET /health` — unauthenticated liveness check (`{status, llm_configured}`)
- `POST /v1/ping` — secret-protected Gemini health/fallback probe
- `GET /v1/state` — secret-protected LLM state snapshot for Go gateway status endpoints
- `POST /v1/cv/extract` — secret-protected structured CV extraction
- `POST /v1/rag/search` — secret-protected RAG vector search (disabled outside `APP_ENV=development`)
- `POST /v1/chat` — secret-protected guarded LangGraph chatbot (non-stream)
- `POST /v1/chat/stream` — secret-protected guarded LangGraph chatbot SSE stream (`token`, `sources`, `done`, `error`)

## Knowledge Base Ingestion

```bash
python -m app.rag.ingest --dry-run
python -m app.rag.ingest
```
