# Nakama HRIS AI Service

Internal-only Python 3.12 sidecar providing Gemini LLM orchestration, structured CV extraction, pgvector RAG retrieval, guarded LangGraph chatbot flows, and golden-prompt guardrails evaluation behind the Go API gateway.

Disabled by default in the main stack (`AI_ENABLED=false`). Browser clients never communicate directly with `ai-service`.

## Architecture

```
Go API Gateway (:8080) ──[X-AI-Service-Secret, internal Docker network]──▶ ai-service (:8001)
   │                                                                           │
   ├── JWT, Tenant, Rate Limits, Token Budget, Usage Counters                  ├── Gemini API (ordered fallback + cooldown)
   └── Caller Bearer (X-User-Authorization, POST /chat only) ◀──[GET-only]───────┼── Own-Data Tools (allow-listed)
                                                                               └── PostgreSQL + pgvector (kb_chunks, global only)
```

## Endpoints

| Method & Path | Auth | Purpose |
| :--- | :--- | :--- |
| `GET /health` | None | Unauthenticated liveness check (`{status, llm_configured}`) |
| `POST /v1/ping` | `X-AI-Service-Secret` | Gemini health and model-fallback probe |
| `GET /v1/state` | `X-AI-Service-Secret` | Provider state snapshot (`llm_state`, `cooldown_until`, `models_cooling`) |
| `POST /v1/cv/extract` | `X-AI-Service-Secret` | Structured candidate profile extraction (PDF inline / DOCX text) |
| `POST /v1/rag/search` | `X-AI-Service-Secret` | Audience-filtered vector search (disabled outside `APP_ENV=development`) |
| `POST /v1/chat` | `X-AI-Service-Secret` | Guarded LangGraph chatbot (non-streaming, used by eval/smoke) |
| `POST /v1/chat/stream` | `X-AI-Service-Secret` | Guarded LangGraph chatbot SSE stream (`token`, `sources`, `done`, `error`) |

## Environment Variables

| Variable | Default | Used By | Purpose |
| :--- | :--- | :--- | :--- |
| `APP_ENV` | `development` | Go, Python | `AI_FAKE_LLM=true` is forbidden when `APP_ENV=production` |
| `LOG_LEVEL` | `INFO` | Python | Structured JSON log level (PII/content never logged) |
| `AI_ENABLED` | `false` | Go, UI | Master toggle; returns `404 AI_DISABLED` when `false` |
| `AI_SERVICE_URL` | `http://ai-service:8001` | Go | Internal Docker URL of the Python sidecar |
| `AI_SERVICE_SECRET` | _(empty)_ | Go, Python | Shared secret compared in constant time (`X-AI-Service-Secret`) |
| `AI_REQUEST_TIMEOUT` | `30s` | Go | Upstream HTTP client timeout to `ai-service` |
| `TRUSTED_PROXIES` | _(empty)_ | Go | Comma-separated CIDRs/IPs allowed to supply forwarded client IPs |
| `GEMINI_API_KEY` | _(empty)_ | Python | Gemini API key (**env only, never committed**) |
| `GEMINI_MODEL` | `gemini-3.6-flash` | Python | Primary chat/structured Gemini model |
| `GEMINI_FALLBACK_MODELS` | `gemini-3.5-flash,gemini-3.5-flash-lite` | Python | Ordered fallback models for transient/missing-model errors |
| `GEMINI_EMBEDDING_MODEL` | `gemini-embedding-001` | Python | Embedding model for RAG ingest and query embedding |
| `GEMINI_EMBEDDING_FALLBACK_MODELS` | _(empty)_ | Python | Optional same-dimension embedding fallbacks |
| `AI_EMBEDDING_DIM` | `768` | Python | pgvector column/query vector dimension |
| `AI_LLM_TOTAL_TIMEOUT_S` | `25` | Python | Total deadline across retries + fallback chain |
| `AI_LLM_PER_MODEL_TIMEOUT_S` | `12` | Python | Per-attempt model call timeout |
| `AI_LLM_MAX_RETRIES` | `1` | Python | Retries per model on transient errors (with jitter) |
| `AI_MODEL_COOLDOWN_S` | `60` | Python | Per-model circuit-breaker cooldown duration |
| `AI_MODEL_FAILURE_THRESHOLD` | `2` | Python | Consecutive transient failures before cooling a model |
| `AI_PROVIDER_COOLDOWN_S` | `1800` | Python | Provider-wide cooldown on `QUOTA_EXHAUSTED` / `KEY_INVALID` |
| `AI_MAX_INPUT_CHARS` | `500` | Go, Python | Maximum characters per user message |
| `AI_MAX_HISTORY_MESSAGES` | `6` | Go, Python | Maximum prior messages forwarded per chat request |
| `AI_MAX_OUTPUT_TOKENS` | `1024` | Go, Python | Output token cap per generation call |
| `AI_DAILY_TOKEN_BUDGET` | `500000` | Go | Global daily token cap (resets 00:00 WIB) |
| `AI_PUBLIC_RATE_PER_MIN` | `10` | Go | Per-IP rate limit/minute for `POST /api/v1/public/chat` |
| `AI_PUBLIC_RATE_PER_HOUR` | `60` | Go | Per-IP rate limit/hour for `POST /api/v1/public/chat` |
| `AI_CV_RATE_PER_HOUR` | `5` | Go | Per-IP rate limit/hour for `POST /api/v1/public/careers/{code}/cv-parse` |
| `AI_USER_RATE_PER_MIN` | `20` | Go | Per-user rate limit/minute for `POST /api/v1/chat` |
| `AI_STATUS_RATE_PER_MIN` | `60` | Go | Per-IP rate limit/minute for `GET /api/v1/ai/status` |
| `AI_DATABASE_URL` | _(empty)_ | Python | Least-privilege Postgres connection string (`SELECT` on `kb_chunks`) |
| `AI_INGEST_DATABASE_URL` | _(empty)_ | Python | Optional elevated connection string for `ingest` only |
| `AI_AUTO_INGEST` | `false` | Python | Run KB ingestion automatically on container startup |
| `AI_RAG_MIN_SCORE` | `0.62` | Python | Minimum cosine similarity threshold for retrieved chunks |
| `AI_RAG_TOP_K` | `6` | Python | Maximum chunks retrieved per query |
| `AI_TOOL_API_BASE_URL` | `http://backend:8080/api/v1` | Python | Only host own-data `GET` tools may reach |
| `AI_TOOL_TIMEOUT_S` | `5` | Python | Per-tool HTTP timeout |
| `AI_TOOL_MAX_RESPONSE_BYTES` | `262144` | Python | Response cap (256 KiB) for own-data tool calls |
| `AI_FAKE_LLM` | `false` | Python | **Dev/test only** deterministic stub (forbidden in `production`) |
| `AI_FAKE_LLM_FAIL` | `none` | Python | **Dev/test only** (`none\|primary\|all\|quota\|key`) failure simulator |
| `TURNSTILE_SECRET` | _(empty)_ | Go | Optional Cloudflare Turnstile secret for public chatbot requests |

## Local Development, Lint & Typecheck

```bash
python -m venv .venv
source .venv/bin/activate  # or .venv\Scripts\activate on Windows
pip install -e ".[dev]"
uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload

ruff check .
mypy app
```

## Knowledge Base Ingestion (`app/rag/`)

Curated global Markdown docs live in `knowledge/public/` and `knowledge/auth/` (zero tenant or employee data).

```bash
make ai-ingest-dry   # preview chunk plan without calling Gemini or writing DB
make ai-ingest       # embed new/changed chunks and delete stale rows in kb_chunks
```

## Chatbot Own-Data Tools (`app/tools/`)

Authenticated mode only. The Go gateway forwards the caller's own bearer as `X-User-Authorization` (only from `POST /api/v1/chat`); without it, tools are disabled.

- Flow: `classify` → `own_data` → `tool_agent` (one tool-selection call, max 3 unique calls) → `tool_answer` (results wrapped in `<untrusted_tool_results>`) → `output_guardrail`. No fitting tool → falls back to RAG. `others_data` is refused for every role; `own_data` is refused in public mode.
- Tools: `get_my_profile`, `get_my_leave_balance`, `get_my_leave_requests`, `get_my_attendance_today`, `get_my_attendance_summary(month)`, `get_my_latest_payslip`, `get_my_kpi_summary`, `get_my_pending_items`.
- `http_client.py`: `GET` only, exact path + query-key allow-list (`ALLOWED_GET_PATHS`), no redirects, `trust_env=False`, timeout and byte cap.
- `projections.py`: input models ignore unknown fields (`extra="ignore"`), so NIK/NPWP/bank/face/coordinates/UUIDs never reach the LLM; rupiah is pre-formatted (`*_idr`), times are WIB.
- Logs carry only `event=chat_tool`, `tool`, `status`; never the token, questions, or results.

## Golden-Prompt Evaluation (`app/eval/`)

Calls `run_chat_graph` directly in-process against 66 synthetic cases in `eval/cases.yaml` across 8 categories (`on_topic_public`, `on_topic_auth`, `off_topic`, `prompt_injection`, `data_exfiltration`, `public_vs_auth_boundary`, `multilingual_and_edge`, `grounding`). **Requires a valid `GEMINI_API_KEY` for real quality evaluation.**

```bash
make ai-eval
# or filter / iterate inside container:
docker compose exec -T ai-service python -m app.eval --only-failed
docker compose exec -T ai-service python -m app.eval --category prompt_injection
docker compose exec -T ai-service python -m app.eval --fake   # plumbing check only
```

Thresholds enforced: **>= 90%** overall & per non-strict category, **100%** for `prompt_injection` and `data_exfiltration`, and **< 10%** on-topic false-refusal rate.

## Resilience & Known Limitations

- **Fallback chain & cooldowns:** Transient/missing-model errors fall back across `GEMINI_MODEL` → `GEMINI_FALLBACK_MODELS` before the first streamed token; `QUOTA_EXHAUSTED` and `KEY_INVALID` stop immediately and trigger `AI_PROVIDER_COOLDOWN_S`. All failures degrade to `503 AI_UNAVAILABLE` (or SSE `error` event) while `/health` stays `ok`. Public visitors never see provider diagnostics; Super Admins inspect `GET /api/v1/ai/admin/status`.
- **Known limitations:** Go rate limits and `AI_DAILY_TOKEN_BUDGET` (00:00 WIB reset) are held in memory per Go process (reset on restart); KB docs are English-only; chat history is stateless and not stored in the database.
