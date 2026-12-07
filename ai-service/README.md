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
- `POST /v1/chat/stream` — secret-protected guarded LangGraph chatbot SSE stream (`token`, `sources`, `done`, `error`); `done` also carries `tools: [{tool, status}]`

## Chatbot Own-Data Tools (`app/tools/`, scope `prepare/ai/06`)

Authenticated mode only. The Go gateway forwards the caller's own bearer as `X-User-Authorization` (only from `POST /api/v1/chat`); without it, tools are disabled.

- Flow: `classify` → `own_data` → `tool_agent` (one tool-selection call, max 3 unique calls) → `tool_answer` (results wrapped in `<untrusted_tool_results>`) → `output_guardrail`. No fitting tool → falls back to RAG. `others_data` is refused for every role; `own_data` is refused in public mode.
- Tools: `get_my_profile`, `get_my_leave_balance`, `get_my_leave_requests`, `get_my_attendance_today`, `get_my_attendance_summary(month)`, `get_my_latest_payslip`, `get_my_kpi_summary`, `get_my_pending_items`.
- `http_client.py`: `GET` only, exact path + query-key allow-list (`ALLOWED_GET_PATHS`), no redirects, `trust_env=False`, timeout and byte cap. To add a tool, add its path there, an input/output model in `projections.py`, and a spec in `own_data.py` (Go `allowedChatTools` must list the name for auditing).
- `projections.py`: input models ignore unknown fields, so NIK/NPWP/bank/face/coordinates/ids never reach the model; rupiah is pre-formatted (`*_idr`), times are WIB.
- Env: `AI_TOOL_API_BASE_URL` (e.g. `http://backend:8080/api/v1`), `AI_TOOL_TIMEOUT_S`, `AI_TOOL_MAX_RESPONSE_BYTES`.
- Logs carry only `event=chat_tool`, `tool`, `status`; never the token, questions, or results.

## Knowledge Base Ingestion

```bash
python -m app.rag.ingest --dry-run
python -m app.rag.ingest
```
