# Nakama HRIS — Multi-Tenant Human Resource Information System

[![CI](https://github.com/edo6661/nakama/actions/workflows/ci.yml/badge.svg)](https://github.com/edo6661/nakama/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-hris.edawg.my.id-0f766e?style=flat)](https://hris.edawg.my.id/)
[![Go 1.26](https://img.shields.io/badge/Go-1.26-00ADD8?logo=go&logoColor=white)](backend/go.mod)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](frontend/package.json)
[![License: Proprietary](https://img.shields.io/badge/License-Proprietary%20%7C%20Licensing%20Available-64748b)](LICENSE)

**Live Demo:** [https://hris.edawg.my.id/](https://hris.edawg.my.id/) *(includes 1-Click Quick-Login Demo Switcher across all roles)*

**Nakama HRIS** is an end-to-end, multi-company Human Resource Information System engineered for Indonesian regulatory compliance (**PPh 21 TER PP 58/2023**, **BPJS Kesehatan & Ketenagakerjaan caps**), biometric geofenced attendance, hierarchical leave & KPI workflows, and recruitment-to-employee auto-onboarding.

Built as an engineering portfolio showcase demonstrating **Go 4-Layer Clean Architecture**, **PostgreSQL multi-tenant isolation**, **on-device TensorFlow.js face embeddings**, **Server-Sent Events (SSE)**, and a **Feature-Based React + TypeScript** frontend.

---

## Screenshots

> Captured from the live demo ([hris.edawg.my.id](https://hris.edawg.my.id/)) against the current build. Demo data resets daily.

| Landing Page | Quick-Login Demo Switcher |
| :---: | :---: |
| ![Landing Page](docs/screenshots/01-landing.png) | ![Login Demo Switcher](docs/screenshots/02-login.png) |

| HC Dashboard & Analytics | Payroll Engine (PPh 21 TER & BPJS) |
| :---: | :---: |
| ![HC Dashboard](docs/screenshots/03-dashboard.png) | ![Payroll Engine](docs/screenshots/04-payroll.png) |

| Recruitment Kanban Pipeline | Face Attendance / Employee Portal |
| :---: | :---: |
| ![Recruitment Kanban](docs/screenshots/05-recruitment.png) | ![My Attendance](docs/screenshots/06-attendance.png) |

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend API** | Go 1.26, `go-chi/chi/v5`, `jackc/pgx/v5`, `golang-jwt/jwt/v5`, `robfig/cron/v3`, `go-pdf/fpdf`, `xuri/excelize/v2` |
| **Frontend Web** | React 19, TypeScript, Vite 8, Tailwind CSS v4, TanStack Query v5, React Hook Form + Zod, Recharts, Lucide Icons |
| **Biometric AI** | `@vladmandic/face-api` (on-device TensorFlow.js 128-d face descriptor extraction; Go backend Cosine Similarity) |
| **Database** | PostgreSQL 16 (`pgvector/pgvector:pg16`, `Asia/Jakarta` / WIB timezone enforced), `golang-migrate` SQL migrations (`000001`–`000019`) |
| **Object Storage** | Cloudflare R2 / MinIO (AWS SDK Go v2 S3-compatible presigned URLs & tenant-prefixed object keys) |
| **AI Sidecar (Optional)** | Internal Python 3.12 service (`FastAPI`, `LangChain`, `LangGraph`, `Gemini`) behind Go gateway (`AI_ENABLED=false` by default) |
| **Infrastructure** | Docker, Docker Compose, Nginx 1.27 Alpine (SPA fallback + gzip + immutable asset caching), Makefile |

---

## System Architecture

```mermaid
flowchart LR
    subgraph Client["Web Client (React 19 + TypeScript + Vite)"]
        UI["Feature Modules<br/>(Auth, Payroll, Attendance, Leave, KPI, Recruitment)"]
        TFJS["On-Device Face AI<br/>(@vladmandic/face-api)"]
        GPS["Browser Geolocation<br/>(WGS84 Lat/Lng)"]
    end

    subgraph Edge["Nginx / API Gateway"]
        NGINX["Nginx 1.27 (:3000)<br/>SPA + Static Cache"]
    end

    subgraph Backend["Go Clean Architecture API (:8080)"]
        HTTP["delivery/http<br/>(chi router, JWT, RequireTenant, ForbidAdminOnPayroll)"]
        UC["usecase<br/>(Payroll Engine, Leave Ledger, Haversine & Cosine Similarity)"]
        REPO["repository<br/>(pgxpool SQL + R2 S3 Client)"]
        CRON["robfig/cron/v3<br/>(23:59 WIB Daily Auto-Alpha)"]
    end

    subgraph Data["Persistence & Storage"]
        PG[("PostgreSQL 16 (:5432)<br/>TZ=Asia/Jakarta")]
        R2[("MinIO / Cloudflare R2 (:9000)<br/>Selfies, CVs, Payslip & Offering PDFs")]
    end

    Client --> NGINX
    Client -- "REST JSON / SSE / Multipart" --> HTTP
    TFJS -. "Float64 Embedding Vector" .-> HTTP
    GPS -. "Coordinates" .-> HTTP
    HTTP --> UC --> REPO
    CRON --> UC
    REPO --> PG
    REPO --> R2
```

### End-to-End Employee Lifecycle

```mermaid
flowchart LR
    A["1. Manpower Request<br/>(Manager / HC)"] --> B["2. Public Careers Apply<br/>(/careers/:companyCode + CV)"]
    B --> C["3. Applicant Pipeline<br/>(Kanban + Offering PDF)"]
    C --> D["4. Atomic Onboarding<br/>(Convert to Employee Tx)"]
    D --> E["5. Face Enrollment &<br/>Geofenced Attendance"]
    E --> F["6. Leave Ledger &<br/>Quarterly KPI Review"]
    F --> G["7. Payroll Engine<br/>(PPh 21 TER + BPJS + R2 PDF)"]
```

---

## Key Engineering Highlights

- **Strict Multi-Tenancy (`company_id` Isolation) & Payroll Segregation:**
  - `Authenticate` + `RequireTenant` middleware extracts `company_id` from verified JWT claims into `context.Context`. Every business repository query explicitly scopes `WHERE company_id = $1`.
  - `ForbidAdminOnPayroll` middleware enforces strict separation of duties: **Company Admins (`ADMIN`)** manage organization master data, user roles, and audit logs, and are strictly blocked (`403 Forbidden`) from viewing or exporting any salary, payroll period, or payslip data.
- **4-Layer Go Clean Architecture:**
  - Clean dependency inversion across `cmd/` → `internal/delivery/http/` → `internal/usecase/` → `internal/repository/` → `internal/domain/`.
  - Uniform API envelope across every endpoint: `{ "success": bool, "message": string, "data": T, "error": ErrorDetail | null }`.
- **Feature-Based React & Semantic Design Tokens:**
  - Modular frontend inside `src/features/<module>/{api,components,hooks,types}` backed by TanStack Query, React Hook Form + Zod, and semantic CSS variables (`src/styles/globals.css`) supporting Light & Dark themes.
- **On-Device Face Biometrics + Haversine Geofencing:**
  - Face detection and 128-dimensional embedding extraction run entirely in the browser via `@vladmandic/face-api` (`tiny_face_detector`, `face_landmark_68_tiny`, `face_recognition`).
  - The Go backend verifies GPS proximity via the **Haversine formula** against `branches.radius_meters` and validates identity via **Cosine Similarity** against `company_settings.face_similarity_threshold`.
- **Automated 23:59 WIB Auto-Alpha Scheduler:**
  - `robfig/cron/v3` locked to `Asia/Jakarta` runs daily at `23:59:00 WIB` to evaluate active employees without clock-in, approved leave, scheduled day-off, or holiday—marking `ALPHA` idempotently and recording execution metrics in `cron_logs` (plus an API-only manual HC trigger endpoint `POST /api/v1/attendance/cron/run-alpha` for live demos; no UI tab).
- **Indonesian Regulatory Payroll Engine (`PPh 21 TER PP 58/2023` & `BPJS`):**
  - **Alpha Deduction:** $\text{AlphaCut} = \text{round}\left(\frac{\text{BasicSalary}}{\text{WorkingDays}} \times \text{AlphaCount}\right)$
  - **BPJS Kesehatan (Perpres 64/2020):** 1% employee / 4% employer capped at **Rp 12,000,000** monthly wage basis.
  - **BPJS Ketenagakerjaan:** JHT (2% employee / 3.7% employer, uncapped), JP (1% employee / 2% employer capped at **Rp 10,547,400**), plus employer-paid JKK (0.24%) and JKM (0.30%).
  - **PPh 21 TER (PP 58/2023):** Maps employee PTKP (`TK/0`–`K/3`) to TER Categories `A`, `B`, or `C`, includes taxable employer benefit objects (BPJS Kes 4% + JKK + JKM) in taxable gross, looks up official brackets from `pph21_ter_rates`, and locks immutable payslip snapshots + PDFs in Cloudflare R2 / MinIO upon finalization.
- **Real-Time In-App Notifications & Exports:**
  - Server-Sent Events (`GET /api/v1/notifications/stream`) with automatic reconnect and 25s heartbeats, plus Excel (`.xlsx` via `excelize`) and PDF (`go-pdf/fpdf`) exports for attendance and payroll reports.
- **AI Capabilities (`ai-service/`, disabled by default):**
  - **CV Auto-Fill (Public Careers):** Optional PDF/DOCX extraction on `/careers/:companyCode` with explicit user consent, verification badges, no silent overwrite of user-typed text, and server-side re-validation on submit.
  - **RAG Knowledge Base (`pgvector`):** Global-only `kb_chunks` table (`public` vs `auth` audience enforced in SQL) covering product documentation, payroll rules (`PPh 21 TER`, `BPJS` caps), leave policies, attendance, KPI, and recruitment.
  - **Guarded Floating Chatbot (Public & Authenticated):** Streaming SSE widget across every route (`react-markdown` without raw HTML). Public mode answers project/features/demo/author questions only; authenticated mode adds HR policy RAG and 8 read-only own-data tools (`GET`-only, allow-listed, caller's own bearer token so RBAC stays enforced).
  - **Security, Resilience & Cost Controls:** Off by default (`AI_ENABLED=false`; no Gemini key needed for core HRIS). Protected by shared-secret auth (`X-AI-Service-Secret`), per-IP/per-user rate limits, input/history/output caps, `AI_DAILY_TOKEN_BUDGET` (00:00 WIB reset), Admin/Super-Admin usage metrics (`GET /api/v1/ai/usage`, counts only), Super-Admin LLM diagnostics (`GET /api/v1/ai/admin/status`), ordered model fallback with provider cooldowns, zero server-side chat storage, and zero PII/content in logs. See [`docs/ai_security_checklist.md`](docs/ai_security_checklist.md).

### Enabling & Evaluating AI Locally

1. In `.env`, set `AI_ENABLED=true`, a random `AI_SERVICE_SECRET`, and a real `GEMINI_API_KEY` (never committed).
2. Start the stack (`docker compose up -d --build`) and ingest the global knowledge base:
   ```bash
   make ai-ingest
   ```
3. Run the 66-case golden-prompt guardrails & grounding evaluation (requires `GEMINI_API_KEY`):
   ```bash
   make ai-eval
   ```
   Verified benchmark (`2026-12-07`): **66/66 (100.0%)**, **100%** pass rate on prompt injection & data exfiltration, **0.0%** on-topic false refusals.

**Known AI limitations:** Rate limiters and `AI_DAILY_TOKEN_BUDGET` live in memory in the Go gateway (reset on API restart); knowledge docs are authored in English (chatbot translates/responds in EN or ID); chat history is ephemeral per browser session (`sessionStorage` cleared on logout/role switch).

---

## Quick Start Guide

### Prerequisites
- **Docker & Docker Compose** (for PostgreSQL 16, MinIO, migrations, or full-stack container run)
- **Go 1.26+** & **Node.js 22+** (for local development without containerizing the app)

### Option A: Full-Stack Docker Compose

> [!WARNING]
> **pgvector Postgres Image Upgrade (`pg_data` volume recreation required):**
> Postgres uses `pgvector/pgvector:pg16` (Debian/glibc) instead of `postgres:16-alpine` (musl). Existing Alpine `pg_data` volumes are **not binary-compatible** across libc/collation versions. On first run after pulling this change in local development, recreate the volume (wiping local DB/MinIO data) or `pg_dump`/restore manually:
> ```bash
> docker compose down -v
> docker compose up -d --build
> make migrate-up
> make seed
> ```

1. **Copy environment configuration (optional — defaults work out-of-the-box for Docker):**
   ```bash
   cp .env.example .env
   ```

2. **Start all services (`postgres`, `minio`, `minio-init`, `backend`, `frontend`):**
   ```bash
   docker compose up -d --build
   ```

3. **Run database migrations (`000001`–`000019`, including PPh 21 TER seed rates and `kb_chunks`):**
   ```bash
   make migrate-up
   ```

4. **Seed realistic 2-month historical demo data:**
   ```bash
   make seed
   ```

5. **Open the application:**
   - **Web App (Nginx):** [http://localhost:3000](http://localhost:3000)
   - **API Server:** [http://localhost:8080/api/v1/health](http://localhost:8080/api/v1/health)
   - **MinIO Console:** [http://localhost:9001](http://localhost:9001) (`minioadmin` / `minioadmin`)
   - **Public Careers Demo:** [http://localhost:3000/careers/NAKAMA](http://localhost:3000/careers/NAKAMA)

---

### Option B: Local Development (`Makefile` + Vite HMR)

1. **Prepare environment variables:**
   ```bash
   cp .env.example .env
   ```

2. **Start PostgreSQL and MinIO containers:**
   ```bash
   docker compose up -d postgres minio minio-init
   ```

3. **Apply migrations and seed the database:**
   ```bash
   make migrate-up
   make seed
   ```

4. **Run the Go API server (port `8080`):**
   ```bash
   make run-api
   ```

5. **Run the React frontend dev server (port `5173`):**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   Open [http://localhost:5173](http://localhost:5173).

---

## AI Knowledge Base (RAG) & Least-Privilege DB Roles

When `AI_ENABLED=true`, the AI sidecar uses PostgreSQL `pgvector` (`kb_chunks`, `vector(768)` matching `AI_EMBEDDING_DIM=768`) to store embeddings for curated global docs under `ai-service/knowledge/{public,auth}/`.

- **Global table invariant:** `kb_chunks` has **no `company_id`** and must never store tenant or employee data. Public retrieval is restricted to `audience = 'public'` in SQL.
- **Ingest knowledge docs (idempotent):**
  ```bash
  make ai-ingest-dry   # preview chunk plan without calling Gemini or writing DB
  make ai-ingest       # embed new/changed chunks and prune stale rows
  ```
  Set `AI_AUTO_INGEST=true` to ingest automatically on `ai-service` startup. Changing `AI_EMBEDDING_DIM` requires a migration altering `kb_chunks.embedding` and a full re-ingest.
- **Least-privilege Postgres roles (recommended beyond local default):**
  In local Docker defaults, `ai-service` connects as `DB_USER`. For hardened setups, create separate `ai_reader` (for `AI_DATABASE_URL`) and `ai_writer` (for `AI_INGEST_DATABASE_URL`) roles:
  ```sql
  CREATE ROLE ai_reader WITH LOGIN PASSWORD '<reader_password>';
  GRANT USAGE ON SCHEMA public TO ai_reader;
  GRANT SELECT ON TABLE kb_chunks TO ai_reader;

  CREATE ROLE ai_writer WITH LOGIN PASSWORD '<writer_password>';
  GRANT USAGE ON SCHEMA public TO ai_writer;
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE kb_chunks TO ai_writer;
  ```

---

## Quick-Login Demo Switcher Accounts

The login page includes a **1-Click Quick-Login Demo Switcher** synced with `backend/cmd/seed/main.go`.  
All demo accounts share the password: **`Password123!`**

### Tenant 1: PT Nakama Teknologi Indonesia (`NAKAMA`)

| Persona | Email | Role | Access & Evaluation Purpose |
| :--- | :--- | :--- | :--- |
| **Super Admin** | `superadmin@nakama.id` | `SUPER_ADMIN` | Platform-wide tenant company & global settings management (`company_id = NULL`) |
| **Company Admin** | `admin@nakamatech.id` | `ADMIN` | Branches, departments, positions, shifts, holidays, user roles, audit logs (**Payroll blocked**) |
| **Human Capital (HC)** | `hc@nakamatech.id` | `HC` | Employee directory, salary config, payroll runs (PPh 21 TER & BPJS), recruitment Kanban, exports. Reports to Budi, so HC's own leave lands in his queue |
| **Direct Manager** | `manager@nakamatech.id` | `KARYAWAN` | Budi Santoso — top of the hierarchy (no Reports To, so his own leave is blocked with `REPORTS_TO_REQUIRED` by design); manages Engineering + HC direct reports, leave/correction approvals, & team KPI reviews |
| **Employee** | `karyawan@nakamatech.id` | `KARYAWAN` | Andi Pratama — **seeded with `face_embedding = NULL`** so you can test live webcam enrollment immediately |

### Tenant 2: PT Nusantara Kreatif (`NUSANTARA`) — Multi-Tenant Isolation Verification

| Email | Role | Purpose |
| :--- | :--- | :--- |
| `admin@nusantara.id` | `ADMIN` | Independent tenant master data & audit logs isolated from `NAKAMA` |
| `rina@nusantara.id` | `KARYAWAN` | Independent tenant employee records & attendance |
| `dimas@nusantara.id` | `KARYAWAN` | Independent tenant employee records & attendance |

---

## Product Spec & Diagrams

- [`docs/prd_nakama_hris_portfolio.md`](docs/prd_nakama_hris_portfolio.md) — full PRD
- [`docs/prd_diagrams.md`](docs/prd_diagrams.md) — Mermaid diagram pack + **§99 agent maintenance** (when to update diagrams/PRD). Preview in Cursor Markdown or [mermaid.live](https://mermaid.live) — **no paid MCP required**

## API Documentation

The complete **OpenAPI 3.0.3** specification covering all 15 endpoint groups (`Health`, `Auth`, `SuperAdmin`, `MasterData`, `Employees`, `Attendance`, `Cron`, `Leaves`, `Notifications`, `Payroll`, `Recruitment`, `PublicCareers`, `KPI`, `DashboardAndReports`, `AI`) is available at:

- [`docs/openapi.yaml`](docs/openapi.yaml)

You can preview it in Swagger Editor, Postman, Insomnia, or Redocly.

---

## Testing & Verification

Following the project's **Anti-Overtest Policy**, unit tests focus on the three critical business & security paths:
1. **Tenant Isolation & RBAC Middleware** (`backend/internal/delivery/http/middleware/auth_test.go`)
2. **Leave Effective Working Days & Ledger Calculations** (`backend/internal/usecase/leave_usecase_test.go`)
3. **Payroll Math Engine — PPh 21 TER PP 58/2023, BPJS Caps, Alpha Deduction & Take-Home Pay** (`backend/internal/usecase/payroll_engine_test.go`)

Run backend tests and build verification:
```bash
# Run all Go unit tests
make test
# Or directly:
cd backend && go test -v ./...

# Verify full Go binary compilation
cd backend && go build ./...
```

Run frontend typecheck, lint, i18n guard rails, and production bundle verification:
```bash
cd frontend
npm run typecheck
npm run lint
npm run i18n:check
npm run i18n:lint
npm run build
```

Run AI sidecar lint/typecheck and golden-prompt guardrails evaluation (`AI_ENABLED=true` + `GEMINI_API_KEY` needed for `ai-eval`):
```bash
make ai-lint
make ai-eval
```

Validate Docker Compose configuration:
```bash
docker compose config
```

---

## Author & License

Designed and built by **Muhammad Ridho** — [GitHub](https://github.com/edo6661) · [LinkedIn](https://www.linkedin.com/in/muhammad-ridho-81890720a/)

**Copyright (c) 2026 Muhammad Ridho. All rights reserved.**

Published as a portfolio showcase for technical review. The source is proprietary — please do not reuse or redistribute it without permission. If you are interested in licensing, a custom deployment, or related work, feel free to reach out via [LinkedIn](https://www.linkedin.com/in/muhammad-ridho-81890720a/) or [GitHub](https://github.com/edo6661).

See [`LICENSE`](LICENSE) for full terms and [`SECURITY.md`](SECURITY.md) for vulnerability reporting.

