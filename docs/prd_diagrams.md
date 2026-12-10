# Nakama HRIS — PRD Diagrams Pack

> Visual companion to [`prd_nakama_hris_portfolio.md`](prd_nakama_hris_portfolio.md).  
> Format: **Mermaid** (gratis — Cursor Markdown preview / GitHub / [mermaid.live](https://mermaid.live)).  
> **Tidak perlu MCP berbayar.**  
> **Agent maintenance rules:** see **§99** below + `AGENTS.md` → “PRD Diagrams”.

Cara lihat: preview Markdown di Cursor, atau paste blok ke https://mermaid.live.

---

## 1. Arsitektur sistem (multi-tenant)

```mermaid
graph TB
  subgraph Clients["Clients"]
    WEB["React Web<br/>TF.js webcam · Quick-Login · EN/ID UI · Chatbot"]
    MOB["Flutter Mobile<br/>TFLite · optional later"]
    PUB["Public Careers<br/>/careers/:code · CV Auto-Fill · Public Chatbot"]
  end

  subgraph Edge["Delivery"]
    NGINX["Frontend Nginx :3001"]
    API["Go API :8080<br/>JWT · RBAC · Tenant · AI Gateway & Limits"]
  end

  subgraph Domain["Business modules"]
    REC["Recruitment + offering PDF + QR"]
    EMP["Employees + Face · Docs vault<br/>Contracts · Movements · Disciplinary"]
    ATT["Attendance<br/>Geofence + Cosine"]
    LEV["Leave ledger"]
    PAY["Payroll<br/>PPh 21 TER + BPJS + QR"]
    KPI["KPI quarterly"]
    DASH["Dashboard + Announcements"]
    ASSET["Company assets<br/>assign / return"]
    OFFB["Offboarding<br/>resign → clearance"]
    MASTER["Master data<br/>branch · shift · holiday · users"]
    AUDIT["Audit logs"]
    NOTIF["Notifications SSE/poll"]
    CRON["Cron 23:59 WIB Alpha"]
    VERIFY["Public QR verify<br/>/verify/:code"]
  end

  subgraph AI["Optional AI Sidecar (internal :8001 · AI_ENABLED=false default)"]
    PY["ai-service Python 3.12<br/>FastAPI · LangChain · LangGraph · Gemini"]
  end

  subgraph Data["Storage"]
    PG[("PostgreSQL 16 + pgvector<br/>company_id scope · CASCADE<br/>global kb_chunks (no PII)")]
    R2[("Cloudflare R2 / MinIO<br/>selfie · master face · CV · payslip PDF")]
  end

  WEB --> NGINX --> API
  MOB --> API
  PUB --> API
  PUB --> VERIFY
  API --> REC & EMP & ATT & LEV & PAY & KPI & DASH & ASSET & OFFB & MASTER & AUDIT & NOTIF & VERIFY
  API -- "X-AI-Service-Secret" --> PY
  PY -. "GET-only + caller JWT<br/>(auth own-data tools)" .-> API
  PY --> PG
  CRON --> ATT
  REC & EMP & ATT & LEV & PAY & KPI & DASH & ASSET & OFFB & MASTER & AUDIT & NOTIF --> PG
  EMP & ATT & REC & PAY -. files .-> R2
```

---

## 2. Go Clean Architecture (backend layers)

```mermaid
flowchart TB
  CMD["cmd/api · cmd/seed"] --> HTTP["delivery/http<br/>handler · router · middleware"]
  HTTP --> UC["usecase<br/>business rules"]
  UC --> DOM["domain<br/>entities · interfaces"]
  UC --> REPO["repository/postgres<br/>+ storage R2"]
  REPO --> DOM
  REPO --> PG[(PostgreSQL)]
  REPO --> R2[(R2 / MinIO)]
```

---

## 3. Peta modul & aktor (siapa pakai apa)

```mermaid
flowchart LR
  SA["Super Admin"] --> T["Tenants / company settings"]
  SA --> AIADM["AI LLM Diagnostics (/ai/admin/status)"]
  SA --> AIUSE["AI Usage Counts (/ai/usage)"]
  ADM["Company Admin"] --> M["Master data<br/>branches · shifts · holidays · users"]
  ADM --> EDIR["Employees directory"]
  ADM --> ANN["Announcements"]
  ADM --> AST["Company assets"]
  ADM --> AUD["Audit logs"]
  ADM --> AIUSE
  ADM -. forbidden .-> PAYX["Payroll + salary numbers"]
  ADM -. forbidden .-> AIADM
  HC["HC"] --> EDIR
  HC --> SAL["Employee salary / bank / tax"]
  HC --> DOCS["Docs vault · contracts<br/>movements · disciplinary"]
  HC --> ATTM["Attendance monitor"]
  HC --> PAY["Payroll console"]
  HC --> PIPE["Recruitment pipeline + AI CV profile"]
  HC --> LEVA["Leave approvals"]
  HC --> ANN
  HC --> AST
  HC --> OFF["Offboarding clearance"]
  MGR["Direct Manager"] --> APPR["Team leave · corrections · KPI"]
  MGR --> MP["Manpower request"]
  MGR --> OFFR["Offboarding review (direct reports)"]
  EMP["Employee"] --> ME["Clock · leave · payslip · KPI · face<br/>own docs · contracts · assets · resign"]
  SA & ADM & HC & MGR & EMP --> CHATA["AI Chatbot (auth RAG + own-data tools)"]
  PUB["Applicant / Public"] --> CAREER["Public careers apply + CV AI auto-fill"]
  PUB --> CHATP["AI Chatbot (public mode only)"]
  PUB --> VFY["QR verify payslip / offering<br/>GET /public/verify/:code"]
```

---

## 4. Multi-tenancy & JWT context

```mermaid
sequenceDiagram
  autonumber
  actor U as User
  participant Web as React
  participant API as Go API
  participant MW as Auth + Tenant MW
  participant Repo as Repository
  participant DB as PostgreSQL

  U->>Web: Login / Quick-Login
  Web->>API: POST /auth/login
  API->>DB: users + user_companies
  API-->>Web: access JWT {user_id, company_id, role, is_super_admin}
  Web->>API: Business request + Bearer
  API->>MW: Validate JWT
  MW->>MW: Inject company_id into context
  MW->>Repo: usecase call
  Repo->>DB: SELECT … WHERE company_id = $1
  Note over Repo,DB: Super Admin routes skip company filter<br/>on /superadmin/*
  Note over Web: Post-login: use location.state.from<br/>only if new role may access it
```

---

## 5. RBAC ringkas (batasan keras)

```mermaid
flowchart TB
  subgraph Allowed["Allowed paths by role"]
    SA["Super Admin → /superadmin/companies"]
    AD["Admin → master-data, employees, announcements,<br/>assets, audit · ❌ payroll · ❌ salary tab"]
    HC["HC → employees+salary+docs/contracts/movements/disciplinary,<br/>attendance, payroll, recruitment, leave, assets, offboarding"]
    MG["Manager → team approvals, corrections,<br/>manpower, team KPI, offboarding review"]
    KY["Karyawan → attendance, leave, payslips, KPI, profile,<br/>own docs/contracts/assets, resign"]
    PUB["Public → /careers/:code · /verify/:code"]
  end

  AD -->|deep-link /payroll| F403["403 Forbidden"]
  KY -->|deep-link /employees| F403
```

---

## 6. Siklus hidup karyawan (E2E)

```mermaid
flowchart TD
  A["Manpower Request<br/>Manager / HC"] --> B["Job posting"]
  A -.->|"reviewer: HC, or direct manager if policy DIRECT_MANAGER<br/>API can_review gates Approve/Reject"| AP["PENDING → APPROVED"]
  A -.->|reject needs review_note| AR["REJECTED + reason to requester"]
  B --> C["Public apply<br/>/careers/CODE"]
  C --> D["Pipeline<br/>APPLIED → … → OFFERING → HIRED"]
  D --> OL["Offering letter PDF + QR → R2"]
  D --> E["Convert to Employee<br/>+ user account"]
  E --> F["Face enrollment<br/>TF.js · 1 face · embedding → DB<br/>photo → R2"]
  F --> F2["Contracts · Docs vault · Assets<br/>Announcements (company-wide)"]
  F2 --> G["Daily ops"]
  G --> G1["Clock in/out + selfie evidence"]
  G --> G2["Leave request"]
  G --> G3["KPI realization"]
  G --> G4["Month calendar view<br/>compact grid + day selfies"]
  G --> G5["Career movements / disciplinary (HC)"]
  G --> G6["Offboarding: resign → review → clearance → complete"]
  G1 --> H["Attendance recap<br/>+ Alpha cron + corrections"]
  G2 --> I["Leave ledger"]
  H & I --> J["Monthly payroll<br/>full-month · no mid-month prorata"]
  J --> K["FINALIZED + PDF + QR → R2"]
  K --> L["Employee My Payslips"]
  K --> V["Public /verify/:code<br/>authenticity only · no salary PII"]
  OL --> V
```

---

## 7. Face enrollment (master embedding)

```mermaid
sequenceDiagram
  autonumber
  actor A as HC or Employee
  participant UI as FaceEnrollmentWidget
  participant TF as TF.js face-api
  participant API as Go Employee API
  participant DB as PostgreSQL
  participant R2 as R2 / MinIO

  A->>UI: Capture face photo (new or Replace)
  UI->>TF: Detect faces
  alt Not exactly 1 face
    TF-->>UI: Block submit
  else Exactly 1 face
    TF->>TF: Extract embedding vector
    UI->>API: POST face-enrollment {embedding, compressed photo}
    API->>R2: Store master photo
    API->>DB: Save employees.face_embedding + photo key
    API->>R2: Best-effort delete previous key (replace)
    API-->>UI: 200 OK enrolled (audit ENROLL_FACE)
  end

  opt Delete master photo (confirm dialog)
    A->>UI: Delete Photo
    UI->>API: DELETE face-enrollment (HC: /employees/{id} · self: /employees/me)
    API->>DB: SET face_embedding = NULL, face_photo_url = NULL (tenant-scoped)
    API->>R2: Best-effort delete old key (DB first)
    API-->>UI: 200 OK (idempotent, audit DELETE_FACE when something was removed)
    Note over UI,DB: Badge Face Pending - clock-in/out maps to FACE_NOT_ENROLLED until re-enroll
  end
  Note over API: Backend never runs ML inference<br/>only stores vector + later cosine compare
  Note over A: Admin = read-only (no capture / replace / delete)
```

---

## 8. Presensi: on-device embedding + geofence

```mermaid
sequenceDiagram
  autonumber
  actor E as Employee
  participant UI as WebcamClockWidget
  participant TF as TF.js face-api
  participant API as Go Attendance API
  participant DB as PostgreSQL
  participant R2 as R2 / MinIO

  E->>UI: Clock-in / Clock-out
  UI->>UI: GPS vs branch radius (Haversine)
  Note over UI: Demo: Allow outside geofence<br/>submits branch coords
  UI->>TF: Detect face + extract embedding
  TF-->>UI: float vector
  UI->>API: POST clock-in/out<br/>{lat,lng,embedding,photo}
  API->>DB: Load master face_embedding + company threshold
  API->>API: Cosine similarity ≥ threshold?
  alt Fail
    API-->>UI: 400 face / geofence error
  else Pass
    API->>R2: Upload compressed selfie
    API->>DB: Upsert attendance PRESENT/LATE<br/>store clock_*_photo_url
    API-->>UI: 200 OK
  end
```

---

## 9. Auto-Alpha cron + koreksi partial

```mermaid
flowchart TD
  CRON["Cron 23:59 WIB<br/>+ HC manual API trigger"] --> Q{"Active employee<br/>no OFF / leave / clock-in?"}
  Q -->|yes| ALPHA["Insert / mark ALPHA"]
  Q -->|no| SKIP["Skip / idempotent re-run"]

  EMP["Employee"] --> COR["Correction request<br/>in-only / out-only / both<br/>proposed_* nullable"]
  COR --> PEN["PENDING · My requests list"]
  PEN --> BADGE["Monitor pending badge"]
  PEN --> MGR["Manager or HC review"]
  MGR -->|approve| APP["Apply only non-null proposed clocks<br/>set corrected_at · re-eval LATE/PRESENT if clock-in"]
  MGR -->|reject + review_note 5-500| REJ["REJECTED<br/>reason shown to requester"]
  APP --> UI["History / recap: Corrected chip"]
```

---

## 10. Cuti: hari kerja + approval

```mermaid
flowchart LR
  E["Employee / HC submit leave"] --> R{"reports_to_id?"}
  R -->|empty| X["422 REPORTS_TO_REQUIRED<br/>nothing written · UI banner"]
  R -->|set| V["Validate working days<br/>skip weekend + holidays<br/>balance + overlap"]
  V --> P["PENDING<br/>notify direct manager only"]
  P --> M["Direct Manager queue"]
  P -.-> H["HC may review any request<br/>(never own)"]
  M --> D["APPROVED / REJECTED"]
  H --> D
  D -->|approved| L["Ledger: deduct balance"]
  D -->|rejected: review_note required| RN["Reason saved + audit"]
  D --> N["In-app notification<br/>(includes reason if rejected)"]
```

---

## 11. Payroll engine (full-month)

```mermaid
flowchart TD
  S["DRAFT period"] --> C["CALCULATED<br/>+ formula snapshot per slip<br/>(taxable base, TER cat/rate, PTKP, BPJS bases)"]
  C --> R["REVIEWED_BY_HC"]
  R --> F["FINALIZED<br/>immutable snapshot"]
  F --> PDF["Payslip PDF → R2"]

  subgraph Math["Take-home (per employee)"]
    B["Basic salary"] --> T["+ Fixed allowance"]
    T --> A["− Alpha cut<br/>basic/working_days × alpha_days"]
    A --> BP["− BPJS Kes + TK<br/>with official caps"]
    BP --> TX["− PPh 21 TER<br/>PP 58/2023 cat A/B/C"]
    TX --> NET["Take-home · UI format 12.000.000 no Rp"]
  end

  C -. uses .-> Math
```

---

## 12. Rekrutmen pipeline

```mermaid
stateDiagram-v2
  [*] --> APPLIED: Public apply (+ optional CV AI auto-fill & profile) / HC add
  APPLIED --> SCREENING
  SCREENING --> INTERVIEW
  INTERVIEW --> OFFERING
  OFFERING --> HIRED: Offering letter PDF + saved terms
  OFFERING --> REJECTED
  INTERVIEW --> REJECTED
  SCREENING --> REJECTED
  HIRED --> [*]: Convert to Employee (prefilled from offer, salary greater than 0, onboarded cards hide after 7 days via toggle/search)
  REJECTED --> [*]
```

---

## 13. Notifikasi (in-app)

```mermaid
flowchart LR
  EVT["Domain events<br/>leave · correction · payslip · …"] --> ENG["Notification engine"]
  ENG --> DB[(notifications)]
  DB --> SSE["SSE / polling"]
  SSE --> BELL["Web NotificationBell"]
  BELL --> NAV["Deep link to module"]
```

---

## 14. Stack deploy lokal (Docker)

```mermaid
flowchart TB
  U["Browser :3001"] --> FE["frontend Nginx"]
  FE --> BE["backend Go :8080<br/>API + AI Gateway"]
  BE --> PG["postgres pgvector/pgvector:pg16 :5432<br/>Asia/Jakarta"]
  BE --> MN["MinIO S3-compatible<br/>R2 stand-in"]
  BE -- "internal net + X-AI-Service-Secret" --> AI["ai-service Python 3.12 :8001<br/>(no host port · non-root aiuser)"]
  AI --> PG
  AI -. "GET-only own-data tools" .-> BE
  BE --> MIG["migrations 000001–000029"]
  SEED["cmd/seed<br/>NAKAMA + NUSANTARA"] --> PG
```

---

## 15. Out-of-scope (jangan digambar sebagai shipped)

```mermaid
mindmap
  root((Deferred))
    Mid-month salary prorata
    Email / WhatsApp notif
    Overtime auto
    360 review
    JobStreet / LinkedIn sync
    Hardware fingerprint
    Overnight shifts
    Annual PPh 21 SPT Dec
    Certified e-sign PSrE
    Flutter mobile full ship
```

---

## 16. Arsitektur AI & Kontrol Keamanan (Go Gateway + Python Sidecar)

```mermaid
flowchart LR
  subgraph Browser["React Client (no direct Python access)"]
    CW["Floating Chat Widget<br/>(sessionStorage only)"]
    CAP["Public Careers Form<br/>(CV Auto-Fill button)"]
  end

  subgraph Gateway["Go API Gateway (:8080)"]
    AUTH["JWT + AI_ENABLED gate"]
    RL["IP / User Rate Limit<br/>+ Body / Input / History Caps"]
    BUD["Daily Token Budget (00:00 WIB)<br/>+ Usage Counters (/ai/usage)"]
    SEC["Inject X-AI-Service-Secret<br/>(+ X-User-Authorization on POST /chat only)"]
  end

  subgraph Sidecar["ai-service (:8001 internal · uid 10001)"]
    VAL["Constant-time secret verify<br/>+ AI_FAKE_LLM production block"]
    LLM["Gemini Wrapper<br/>Fallback chain + Provider cooldown"]
    RAG["pgvector Retriever<br/>(SQL audience filter)"]
    TOOLS["Own-Data Tools (8x)<br/>GET-only allow-list + projections"]
  end

  PG[("PostgreSQL pgvector<br/>kb_chunks (global, no PII)")]
  GEM["Google Gemini API"]

  CW --> AUTH
  CAP --> AUTH
  AUTH --> RL --> BUD --> SEC
  SEC --> VAL
  VAL --> LLM & RAG & TOOLS
  LLM --> GEM
  RAG --> PG
  TOOLS -. "caller JWT GET" .-> Gateway
```

---

## 17. Alur Chatbot LangGraph (Guardrails, RAG, Own-Data Tools)

```mermaid
flowchart TD
  IN["User message + last N history"] --> SAN["Sanitize input<br/>strip ctrl chars & delimiters"]
  SAN --> CLS["Classify intent (temp 0, structured)<br/>+ deterministic injection/emoji guard"]

  CLS -->|prompt_injection / off_topic / others_data| REF["Canned refusal in EN/ID<br/>(no LLM call)"]
  CLS -->|public mode + policy / own_data| REFL["Login-required refusal in EN/ID"]
  CLS -->|smalltalk| ST["Brief greeting + topic suggestions"]

  CLS -->|auth + own_data| TA["tool_agent (max 3 GET calls)<br/>caller bearer · allow-listed endpoints"]
  TA -->|tool selected| TANS["tool_answer<br/>(&lt;untrusted_tool_results&gt; + minimal projections)"]
  TA -->|no fitting tool| RET

  CLS -->|allowed RAG intent| RET["retrieve from kb_chunks<br/>public: audience='public' · auth: 'public','auth'"]
  RET -->|0 chunks above min_score| UNK["I don't know copy (EN/ID)"]
  RET -->|chunks found| GEN["generate answer (temp 0)<br/>cite sources, untrusted context blocks"]

  TANS --> OUT["output_guardrail<br/>no prompt/secret/email/URL leaks + borderline grounded check"]
  GEN --> OUT
  OUT -->|fail| FALL["Safe fallback copy"]
  OUT -->|ok| SSE["Stream SSE: token -> sources -> done(usage, flags, tools)"]
```

---

## 18. Sekuens CV Auto-Fill & Profil Kandidat (`/careers/:code`)

```mermaid
sequenceDiagram
  autonumber
  actor C as Candidate
  participant UI as PublicCareersPage
  participant API as Go Public Careers API
  participant AI as ai-service (/v1/cv/extract)
  participant GEM as Gemini API
  participant DB as PostgreSQL (applicants)

  C->>UI: Select CV file (PDF / DOCX <= 5 MB)
  C->>UI: Click Auto-fill from CV (explicit consent)
  UI->>API: POST /public/careers/{code}/cv-parse (multipart)
  API->>API: Validate open listing, per-IP rate limit, budget, file magic/size
  API->>AI: POST /v1/cv/extract (X-AI-Service-Secret, in-memory)
  alt PDF
    AI->>AI: Validate <= 15 pages, not encrypted
    AI->>GEM: Inline PDF bytes + JSON schema (temp 0)
  else DOCX
    AI->>AI: Extract text (python-docx, <= 30k chars)
    AI->>GEM: Delimited untrusted CV text + JSON schema (temp 0)
  end
  GEM-->>AI: Structured JSON (null if absent)
  AI->>AI: Pydantic normalize URLs/emails/arrays
  AI-->>API: Profile + token usage (file never stored)
  API-->>UI: 200 OK with profile (or 503 AI_UNAVAILABLE - manual form stays usable)
  UI->>UI: Badge prefilled fields - Filled from CV, please verify<br/>Ask before replacing user-typed values
  C->>UI: Review/edit & Submit application
  UI->>API: POST /public/careers/{code}/apply (CV + profile fields)
  API->>API: Re-validate all profile fields server-side
  API->>DB: Insert applicant (profile columns + profile_source=CV_AI|MANUAL)
```

---

## 19. RAG Knowledge Base Ingestion & Audience-Filtered Retrieval

```mermaid
flowchart LR
  DOCS["ai-service/knowledge/<br/>public/*.md · auth/*.md<br/>(curated English, zero PII)"] --> CHUNK["Heading-based chunker<br/>~300–500 tokens + SHA-256 content_hash"]
  CHUNK --> ING["python -m app.rag.ingest<br/>skip unchanged hashes · delete stale chunks"]
  ING -->|"gemini-embedding-001 (768-dim)"| PG[("pgvector kb_chunks<br/>HNSW cosine index<br/>no company_id")]

  Q["User query (translated to English)"] -->|RETRIEVAL_QUERY 768-dim| RET["app/rag/retriever.py"]
  PG -->|"SQL WHERE audience = ANY($allowed)<br/>public: ['public'] · auth: ['public','auth']<br/>+ score >= AI_RAG_MIN_SCORE (0.62)"| RET
  RET --> CTX["Top-K chunks -> LangGraph generate"]
```

---

## 99. Agent maintenance — kapan update diagram / PRD

### Sumber kebenaran

| Doc | Isi |
| :--- | :--- |
| `docs/prd_nakama_hris_portfolio.md` | Spesifikasi produk naratif + cuplikan diagram §1.1–1.3 |
| `docs/prd_diagrams.md` **(this file)** | Paket diagram lengkap (edit di sini dulu) |
| `prepare/fixes/00_INDEX.md` | Keputusan terkunci pasca smoke (payroll model, IDR, partial correction, leave `reports_to` wajib, alasan reject, hapus tab Schedules UI, …) |
| `prepare/i18n/00_INDEX.md` · `prepare/ai/00_INDEX.md` · `prepare/enhancements/00_INDEX.md` | Keputusan i18n (EN default + ID — **shipped**), AI sidecar (**shipped**, optional `AI_ENABLED=false`), dan HR lifecycle enhancements (docs/contracts/assets/offboarding/announcements/QR/disciplinary/movements — **shipped**, §1/§3/§6) |
| `AGENTS.md` | Aturan arsitektur & pointer ke PRD/diagrams |
| `prepare/reminder/02_FULL_FEATURE_SMOKE_TEST.md` | Alur manual yang harus tetap match diagram |

### Wajib sync diagram bila terjadi perubahan ini

| Perubahan kode / keputusan | Diagram yang harus diubah | Juga update PRD body? |
| :--- | :--- | :--- |
| Modul / route / storage baru | §1, §3 | Ya — §3 In-Scope / §4 tech table |
| HR lifecycle enhancements (docs vault, announcements, QR verify, contracts, offboarding, movements, assets, disciplinary) | §1, §3, §5, §6 | **Wajib** — PRD §3 In-Scope + §6.7 |
| Layer backend berubah | §2 | Ya — §4 arsitektur |
| Role / larangan akses (mis. Admin vs payroll/salary) | §3, §5 | Ya — §5.2 RBAC |
| Login redirect / JWT claims | §4 | Opsional §5.1 |
| Face enrollment rules / threshold | §7, §8 | Ya — §6.1 |
| Replace/Delete master face (fix `22`: `DELETE …/face-enrollment`, audit `DELETE_FACE`, Admin read-only) | §7 | Ya — §6.1 |
| Geofence / demo bypass / cosine flow | §8 | Ya — §6.1 |
| Partial correction / `corrected_at` / approve TX | §9 | Ya — §6.1 bila aturan berubah |
| Cron Alpha schedule / idempotency | §9 | Ya — §6.1 |
| Leave working-days / approval chain | §10 | Ya — §6.2 |
| Leave wajib `reports_to_id` (fix `14`), alasan reject `review_note` (fix `16`/`17`) | §10, §9, §12 | Ya — §6.1/§6.2/§6.4 |
| Aturan reviewer manpower (`manpower_approval_policy`, `can_review`, fix `18`) | §6 (lifecycle), §12 | Ya — §6.4 / daftar fitur Manpower |
| Tab Schedules & Cron Demo dihapus dari UI (fix `25`); cron tetap | §9 (label "HC manual trigger" → API-only) | Ya — §6.1 bila menyebut UI demo |
| Kandidat Onboarded disembunyikan setelah 7 hari (fix `27`), offer terms tersimpan (fix `26`) | §12 | Ya — §6.4 |
| Fitur AI (CV auto-fill, RAG, chatbot) shipped — scope `prepare/ai/01`–`08` | §1, §3, §14, §16–§19 (`ai-service`, LangGraph, CV auto-fill, pgvector RAG) | **Wajib** — PRD §1.1, §3, §4, §6.6 |
| i18n shipped (EN default + ID) | Tidak ada diagram; label saja | Ya — PRD §3 |
| Payroll formula / lifecycle status / no-prorata lock | §11 | Ya — §6.3 + Out-of-scope |
| Recruitment stages / offering / convert | §6, §12 | Ya — §6.4 |
| Notification channel (masih in-app only) | §13, §15 | Ya — §6.5 / Out-of-scope |
| Docker ports / MinIO / migration range | §14 | Opsional README |
| Fitur masuk Out-of-scope → In-scope (atau sebaliknya) | §15 + §1/§6 | **Wajib** PRD §3 |
| UI-only polish (scrollbar, IDR `12.000.000`) | §3/§11 label saja bila relevan | Tidak wajib kecuali keputusan produk |

### Prosedur agent (wajib diikuti)

1. **Edit** diagram di `docs/prd_diagrams.md` (bukan hanya chat).
2. Jika diagram menyentuh arsitektur / lifecycle / face sequence → **mirror** cuplikan ke `prd_nakama_hris_portfolio.md` §1.1–1.3 (tetap fence ` ```mermaid `).
3. Jika keputusan produk berubah → update `prepare/fixes/00_INDEX.md` “Decisions Locked” **dan** paragraf PRD terkait.
4. Jangan gambar fitur deferred (§15) sebagai alur produksi.
5. Setelah major diagram change, sebutkan file ini di ringkasan PR/commit.

### Checklist kelengkapan (audit cepat)

Saat menambah fitur besar, pastikan masih terwakili:

- [x] Clients: Web / Public careers / (Flutter deferred)
- [x] Auth: JWT + tenant `company_id` + RBAC hard rules
- [x] Modules: Master, Employees, Attendance, Leave, Payroll, Recruitment, KPI, Dashboard, Notif, Audit, Cron
- [x] HR lifecycle: Announcements, Documents Vault, Contracts, Career Movements, Company Assets, Disciplinary, Offboarding, Public QR Verify
- [x] AI Sidecar (optional `AI_ENABLED=false` default): Go gateway + Python `ai-service`, CV auto-fill, pgvector `kb_chunks` RAG, guarded LangGraph chatbot + GET-only own-data tools
- [x] Storage: Postgres CASCADE + R2 assets
- [x] Face: enrollment ≠ clock (client extract, server cosine only)
- [x] Alpha cron + partial corrections + corrected indicator
- [x] Payroll full-month + TER + BPJS caps + PDF
- [x] Isolation multi-tenant (NAKAMA vs NUSANTARA) tetap tersirat di §4/§14 seed
