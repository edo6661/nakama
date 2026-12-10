# PRD — Nakama (Human Resource Information System)

Product & technical specification · v1.2 · 10 December 2026 · Engineering portfolio (Full-Stack Go, React, Flutter, PostgreSQL) & SaaS-ready.

## 1. Executive Summary & System Flow Visuals

Nakama HRIS is a multi-company platform that manages the full employee lifecycle, from recruitment through automated monthly payslip issuance, in a way that is practical, automated, and well tested.

### 1.1. Architecture & End-to-End Workflow Diagram

The diagram below summarizes how client platforms, the API gateway, system modules, data storage, and the employee lifecycle fit together.

> **Visual companion:** [`prd_diagrams.md`](prd_diagrams.md) — architecture, clean architecture, RBAC, enrollment, attendance, Alpha/corrections, leave, payroll, recruitment, HR lifecycle (contracts/offboarding/assets/disciplinary), notifications, Docker, AI, and out-of-scope.

```mermaid
graph TB
    %% ================= CLIENTS =================
    subgraph Clients["1. Frontend & Client Apps"]
        WEB["React Web App (Desktop)<br/>• Manage All Modules & Roles<br/>• Webcam Attendance (TF.js)<br/>• Quick-Login Demo Switcher<br/>• UI in English / Bahasa Indonesia<br/>• Floating AI Chatbot & CV Auto-Fill"]
        MOB["Flutter Mobile (Android APK)<br/>• Selfie Attendance (TFLite)<br/>• Leave, Payslips, Approvals"]
        PWA["PWA (Mobile Web)<br/>• iOS Alternative"]
    end

    %% ================= BACKEND =================
    subgraph Backend["2. Backend Layer (Go Clean Architecture)"]
        AUTH["Auth, JWT & AI Gateway Middleware<br/>• Token & company_id Validation<br/>• Rate Limit, Daily Token Budget & Shared Secret"]
        CRON["Background Cron Worker<br/>• Runs daily at 23:59 WIB<br/>• Auto-marking Alpha"]
        NOTIF["In-App Notification Engine<br/>• Polling / Server-Sent Events (SSE)"]

        subgraph Engines["Core Business Engines"]
            E_REC["Recruitment Module<br/>Manpower Request ➔ Vacancy ➔ Pipeline"]
            E_EMP["Employee Module<br/>Biodata, Documents, Contracts, Career Movements"]
            E_ATT["Attendance Module<br/>Haversine Geofence + Cosine Vector Match"]
            E_LEV["Leave & Permission Module<br/>Leave Balance Ledger + Manager Approval"]
            E_PAY["Payroll Module<br/>PPh 21 TER (PP 58/2023) + BPJS Cap"]
            E_HR["HR Lifecycle Module<br/>Announcements · Assets · Disciplinary · Offboarding"]
        end
    end

    %% ================= AI SIDECAR =================
    subgraph AI["3. Optional AI Sidecar (:8001 internal · AI_ENABLED=false default)"]
        PYAI["Python 3.12 (FastAPI · LangChain · LangGraph · Gemini)<br/>• CV Extraction (PDF/DOCX)<br/>• Guarded RAG & GET-Only Own-Data Chatbot"]
    end

    %% ================= STORAGE =================
    subgraph Storage["4. Database & File Storage"]
        DB[("PostgreSQL 16+ (pgvector)<br/>• Shared Database scoped by company_id<br/>• Cascade Hard Delete<br/>• Global kb_chunks (no PII)")]
        R2[("Cloudflare R2 (S3 API)<br/>• Master Photos & Selfies<br/>• Documents & Payslip PDFs")]
    end

    %% Client to backend
    WEB --> AUTH
    MOB --> AUTH
    PWA --> AUTH

    %% Auth to engines & AI
    AUTH --> E_REC
    AUTH --> E_EMP
    AUTH --> E_ATT
    AUTH --> E_LEV
    AUTH --> E_PAY
    AUTH --> E_HR
    AUTH --> NOTIF
    AUTH -- "X-AI-Service-Secret" --> PYAI
    PYAI -. "GET-only + caller JWT (own-data tools)" .-> AUTH
    PYAI --> DB

    %% Engines to storage
    CRON --> E_ATT
    E_REC --> DB
    E_EMP --> DB
    E_ATT --> DB
    E_LEV --> DB
    E_PAY --> DB
    E_HR --> DB
    NOTIF --> DB

    E_ATT -. Store Selfie .-> R2
    E_EMP -. Master Photo · Documents · Contracts · Decision Letters .-> R2
    E_REC -. Application Documents .-> R2
    E_PAY -. Payslip PDF Files .-> R2
    E_HR -. Warning letter PDF .-> R2
```

### 1.2. Employee Lifecycle Diagram (End-to-End Flow)

```mermaid
flowchart TD
    %% Recruitment
    A["1. Manpower Request<br/>(Submitted by Manager / HC)"] --> B["2. Job Posting & Incoming Applicants"]
    B --> C["3. Selection Pipeline & Offering Letter"]
    C --> D["4. Hired & 'Convert to Employee' Button"]

    %% Employment & onboarding
    D --> E["5. Account Created & Master Photo Enrolled<br/>(By HC during Onboarding or by the Employee Self-Service)"]
    E --> E2["5b. Contract · Document Vault · Assets · Announcements"]

    %% Daily routine
    E2 --> F["6. Daily Employee Operations"]
    F --> F1["Attendance (Web / Mobile)<br/>Radius & Face Validation"]
    F --> F2["Leave / Sick Permission Request<br/>Direct Manager Approval"]
    F --> F3["Career Movement / Disciplinary (HC)<br/>or Offboarding (Resignation)"]

    %% Automation
    F1 -- No Clock-in by 23:59 --> G1["Cron Automatically Marks ALPHA"]
    F1 -- Present On Time / Late --> G2["Attendance Recap Stored in Database"]
    F2 -- Approved by Manager --> G3["Leave Balance Deducted"]

    %% Payroll
    G1 & G2 & G3 --> H["7. Close Monthly Payroll Period"]
    H --> I["8. Automatic Salary Calculation (Full Month)"]
    I --> I1["Base Salary + Fixed Allowances"]
    I1 --> I2["Less Attendance Deduction (Alpha)"]
    I2 --> I3["Less BPJS Contributions (Health & Employment)"]
    I3 --> I4["Less PPh 21 Tax (TER Scheme)"]
    I4 --> J["9. HC Review & Finalization"]
    J --> K["10. Data Locked & Payslip PDF + QR Verify Stored in R2"]
```

### 1.3. Sequence Diagram: Lightweight Face Attendance (On-Device Extraction)

```mermaid
sequenceDiagram
    autonumber
    actor Employee as Employee (Web / Mobile)
    participant Client as Web (TF.js) / Mobile (TFLite)
    participant GoAPI as Go Backend API
    participant DB as PostgreSQL
    participant R2 as Cloudflare R2

    Employee->>Client: Tap 'Clock In' / 'Clock Out'
    Client->>Client: Check GPS (Coordinates vs Office Branch Radius)
    Client->>Client: Capture Face via Camera & Compress Photo
    Note over Client: Extract Face Vector Embedding<br/>(Float Array, 192/512 Dimensions)
    Client->>GoAPI: POST /api/v1/attendance/clock-in<br/>{ lat, lng, face_embedding, photo_file }
    GoAPI->>DB: Fetch Employee Master Face Embedding
    GoAPI->>GoAPI: Compute Cosine Similarity Between Vectors
    alt Match < Threshold (85%)
        GoAPI-->>Client: 400 Bad Request (Face Does Not Match)
    else Match >= Threshold (85%)
        GoAPI->>R2: Upload Attendance Selfie
        GoAPI->>DB: Record Attendance (Time, Location, Status)
        GoAPI-->>Client: 200 OK (Attendance Recorded Successfully)
    end
```

## 2. Product Goals & Success Criteria

A modular, multi-company (multi-tenant) HRIS that manages the employee lifecycle end to end: Manpower Request, recruitment, onboarding, attendance, leave, and payroll. It is designed as a production-grade portfolio showcase with a SaaS-ready architecture.

### Portfolio Success Indicators

- **Full End-to-End Flow:** Manpower Request $\rightarrow$ Job Posting $\rightarrow$ Applicant Pipeline $\rightarrow$ Hired & Auto Onboarding $\rightarrow$ Attendance & Leave $\rightarrow$ Payroll Engine $\rightarrow$ PDF Payslip.
- **Testing Quality:** The payroll module has mathematical unit tests (PPh 21 TER and BPJS calculations match 100%).
- **Easy Demo Evaluation (Recruiter-Friendly):**
  - A **Quick Switch / Demo Login** feature on the web login page (one click to sign in as Super Admin, Company Admin, HC, Manager, or Employee).
  - A database seeder with 1–2 months of dummy attendance and payroll history so dashboard charts are populated as soon as the demo opens.

## 3. System Scope

### In Scope

- **Multi-tenancy:** Company registration by Super Admin with data isolation based on tenant context. Deleting a tenant also removes users that belong only to that tenant.
- **Employee Management:** Core profile data, direct-manager structure, master face enrollment, and a personal document vault for each employee in R2 (KTP/NPWP/BPJS/certificates; HC + owner).
- **Employment Contracts:** PKWT/PKWTT/PROBATION/INTERNSHIP tracking with optional PDF, self-service read-only access for employees, and an expiring-contracts widget for HC.
- **Career Movements:** Promotion / mutation / demotion / salary-adjustment history (audit log + optional decision-letter PDF; does not automatically change payroll).
- **Company Assets:** Company asset inventory (laptop/phone/access card/other) with an assign/return flow; employees can see the assets currently assigned to them.
- **Disciplinary Records:** VERBAL/SP1–SP3 warning letters with validity period, optional PDF, notifications, and self-service read-only access for employees.
- **Announcements:** Company announcement/policy feed on the dashboard (categories, pinning, optional notification) managed by Admin/HC and readable by all tenant users.
- **Offboarding:** Resignation flow: request → manager/HC review (`review_note` on reject) → HC clearance → complete (deactivates the account) without altering attendance/payroll history.
- **QR Verification (Public):** A unique code on payslip PDFs and offering letters; a rate-limited public endpoint (`/verify/:code`) shows authenticity status without salary or sensitive PII.
- **Multi-Platform Attendance (Web & Mobile):** Geolocation validation (branch radius) and face matching based on client-side vector embeddings. HC and employees can replace or delete the master face photo.
- **Leave & Permission:** Annual leave balance, requests, working-day validation, and direct-manager approval.
- **Payroll Engine (Indonesian Regulations):** Full-month salary components, PPh 21 TER calculation (PP 58/2023), BPJS Kesehatan & Ketenagakerjaan calculation with salary caps, attendance deductions, and PDF payslip issuance.
- **Recruitment & Onboarding:** Manpower Request, public job vacancies, candidate pipeline tracking, automatic offering letter generation, candidate-to-employee conversion, and an automatic onboarding checklist for new hires.
- **In-App Notification:** Internal application notifications (notification bell) using simple polling or Server-Sent Events (SSE).
- **Audit Trail & Usability:** Audit log entries identify the acting user; the dashboard is interactive; tables use icon-only row actions; photos are shown in tables; and attached files can be previewed in place.
- **Pragmatic Data Deletion:** Direct _Hard Delete_ with database-level _Cascade_ relations, without a complex soft-delete mechanism.
- **UI Language (i18n):** English by default plus Bahasa Indonesia (UI only; PDFs/exports stay in English). Users choose through a language switcher (top bar, login, public careers page); the choice is stored in the browser (`localStorage`), with no backend column and no browser-language auto-detection. Regulatory terms (`PPh 21 TER`, `BPJS`, `PTKP`, `NIK`, `NPWP`, `WIB`, `KPI`), user data, and backend notification text are not translated; IDR format stays `12.000.000` and time stays WIB in both languages.
- **AI Features (Optional, `AI_ENABLED=false` by default):** An internal Python sidecar (`ai-service`, FastAPI + LangChain + LangGraph + Gemini) behind the Go API gateway: (a) CV auto-fill (PDF/DOCX) with explicit consent and a verification badge on the public careers form, plus an applicant profile in the pipeline; (b) a global RAG knowledge base in PostgreSQL `pgvector` (`kb_chunks`, `public`/`auth` audience isolation enforced in SQL); and (c) a guarded floating SSE chatbot on public and login pages (with 8 read-only, `GET`-only tools that use the caller's own bearer token). See §6.6 and `docs/ai_security_checklist.md`.

### Deferred to Later Phases (Out of Scope)

- Pro-rated salary for employees joining/leaving mid-month (salary is always calculated per full one-month cycle).
- Third-party email or WhatsApp notifications (in-app only).
- Automatic overtime.
- 360-degree reviews.
- Automatic JobStreet/LinkedIn job-posting API integration.
- Physical fingerprint machines / hardware integration.
- Cross-day (overnight) shifts.
- December-period annual PPh 21 reconciliation (SPT).
- Certified digital signatures (PSrE).

## 4. Architecture & Technology

| Component         | Technology Choice                                   | Notes                                                                                                   |
| :---------------- | :-------------------------------------------------- | :------------------------------------------------------------------------------------------------------ |
| **Web Frontend**  | React (Vite, TypeScript, Tailwind CSS)              | Supports all modules, quick-login demo switcher, floating AI chatbot, and clock-in/out via webcam       |
| **Mobile App**    | Flutter (Android APK & iOS PWA)                     | Employee self-service only: Attendance, Leave, Payslips, Approvals                                      |
| **Backend API**   | Go (Golang) REST API, JWT & AI Gateway              | Clean Architecture, RBAC, AI rate limits & budget, and SSE proxy to the sidecar                         |
| **AI Sidecar**    | Python 3.12 (FastAPI, LangChain, LangGraph, Gemini) | Internal-only (port 8001, non-root); CV extraction, pgvector RAG, guarded chatbot + own-data tools      |
| **Database**      | PostgreSQL 16+ (`pgvector/pgvector:pg16`)           | Shared schema with `company_id` scoping + global `kb_chunks` table (vector 768)                         |
| **Storage**       | Cloudflare R2 (S3-compatible)                       | Master photos, sick-leave proof, CVs, payslip/offering PDFs, document vault, contracts/decision letters, warning letters |
| **Job Scheduler** | Go Native Cron (`robfig/cron`)                      | Automatic daily Alpha attendance evaluation at 23:59 WIB                                                |
| **Notification**  | In-App (HTTP Polling / SSE)                         | Lightweight, with no paid external service dependencies                                                 |

## 5. Multi-Tenancy & Separation of Duties (RBAC)

### 5.1. Account Structure & Tenant Context

- **`users` table (Global):** Stores authentication identity (`id`, `email`, `password_hash`, `is_super_admin`).
- **`user_companies` table (Tenant Pivot):** Maps `user_id`, `company_id`, and `role` (Admin, HC, Employee).
- **`employees` table (Business Data):** All profile and operational data is bound to `company_id`.
- **Scoping Mechanism:**
  - The JWT embeds the active `company_id` claim.
  - Go middleware validates the token, extracts `company_id`, and injects it into `context.Context`.
  - Go repositories filter every query: `WHERE company_id = context.CompanyID`.
  - Super Admin has separate endpoints (`/api/v1/superadmin/*`) without a `company_id` filter.

### 5.2. Role Definitions & Separation of Duties

| Role                        | Main Responsibilities                                                                                                                  | Sensitive Access                                                                      |
| :-------------------------- | :------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------ |
| **Super Admin**             | Registers companies, activates/deactivates tenants.                                                                                    | Global tenant access, with no access to individual employee data.                     |
| **Company Admin**           | Manages employee accounts, branch/shift master data, audit logs, announcements, and asset inventory.                                   | **Must not view payroll/payslips**, to keep internal compensation data confidential.  |
| **HC (Human Capital)**      | Employees (documents/contracts/movements/disciplinary), recruitment, payroll, announcements, assets, offboarding clearance.            | Full access to recruitment, employee data, and salary financial data.                 |
| **Direct Manager**          | Approves subordinates' leave/corrections, reviews KPI, Manpower Requests, and subordinates' offboarding requests.                      | Operational data of direct reports only.                                              |
| **Employee**                | Clock in/out, leave, KPI, payslips, own document vault, read own contracts/movements/disciplinary/assets, submit resignation.          | Own personal data only.                                                               |

## 6. Functional Specification by Module

### 6.1. Multi-Platform Attendance & Master Face Enrollment

- **Master Face Enrollment:**
  - Can be done by **HC** during onboarding or by the **Employee** the first time they use the profile menu.
  - Enrollment validation: a client-side AI model (TF.js / ML Kit) ensures the image contains **exactly 1 detected face** before it is extracted into the master embedding.
  - The photo file is compressed and uploaded to Cloudflare R2, while the float embedding array (vector) is stored in the database column `employees.face_embedding`.
  - **Master photo management:** HC (for any employee) and employees (their own, at `/profile`) can **Replace** (re-enroll via `POST …/face-enrollment`; the previous R2 key is deleted) or **Delete** (`DELETE /employees/{id}/face-enrollment` · `DELETE /employees/me/face-enrollment`). Delete clears `face_embedding` and `face_photo_url` (database first, then a best-effort removal of the R2 object), is idempotent, and is audited as `DELETE_FACE`; afterwards clock-in/out is rejected with `FACE_NOT_ENROLLED` until the employee re-enrolls. Admin remains read-only. Attendance history is not changed.
- **Daily Attendance Methods:**
  - **Geofencing:** Validates the device's GPS coordinates against the office branch's latitude/longitude with a radius threshold (e.g., 100 meters) using the Haversine formula.
  - **Biometric Matching:** The client extracts the selfie vector when the attendance button is pressed. The Go backend compares that vector with the master embedding using _Cosine Similarity_. Attendance is valid if similarity $\ge 85\%$.
- **Automatic Alpha Status:** A Go background cron runs every day at **23:59:00 WIB**. Active employees who have no day-off/OFF shift schedule, no approved leave/permission, and no clock-in record automatically get a record with status `ALPHA`.

### 6.2. Leave & Balance

- **Leave Balance:** An annual leave quota is granted per employee. Taking leave reduces the quota immediately.
- **Working-Day Validation:** Leave requests automatically calculate duration from effective working days (ignoring weekends and public holidays).
- **Approval Hierarchy:** Requests go directly to the direct manager (`reports_to_id`), and notifications are sent only to that manager. Employees (including HC) **without** a `reports_to_id` cannot submit leave: the API returns `422 REPORTS_TO_REQUIRED` without writing any data, and the UI shows a banner asking HC to fill in _Reports To_. HC can set `reports_to_id` for anyone (including assigning themselves to someone else), but nobody may report to themselves and the hierarchy must not form a cycle. HC can still review any request (except their own). **Reject reason:** rejecting leave (as well as attendance corrections and manpower requests) requires a `review_note` (5–500 characters, trimmed); it is stored on the record, shown to the requester (history + notification), and recorded in the audit log. Approving does not use a note; cancellation by the employee needs no reason.

### 6.3. Payroll Engine (Indonesian Regulations)

- **Full-Cycle Assumption:** Salary calculation always applies to one full calendar period (no mid-month pro-rata formula).
- **Salary Components:** Base salary, fixed allowances, attendance (alpha) deduction, BPJS deductions, and PPh 21.
- **Alpha Deduction Calculation:**

  $$\text{Alpha Deduction} = \frac{\text{Base Salary}}{\text{Effective Working Days in Period}} \times \text{Number of Alpha Days}$$

- **PPh 21 Calculation (Monthly TER Scheme — PP 58/2023):**
  - Employee PTKP status master: Category A (TK/0, TK/1, K/0), Category B (TK/2, TK/3, K/1, K/2), or Category C (K/3).
  - Gross income is calculated from total taxable income for the current period.
  - The Average Effective Rate (TER) is determined from a master percentage table based on Category and Gross range.

  $$\text{Monthly PPh 21} = \text{Gross Income} \times \text{TER Rate}$$

- **BPJS Calculation:**
  - **BPJS Kesehatan:** 4% employer, 1% employee (maximum wage base Rp12,000,000).
  - **BPJS Ketenagakerjaan:** JHT (3.7% employer, 2% employee), JP (2% employer, 1% employee, with an annual wage cap), JKK & JKM (fully borne by the company).
- **Payroll Flow:** `DRAFT` $\rightarrow$ `CALCULATED` $\rightarrow$ `REVIEWED_BY_HC` $\rightarrow$ `FINALIZED`. The Finalize step locks the data (_immutable snapshot_) and issues the PDF payslip to Cloudflare R2.
- **Formula Transparency on Payslips:** During calculation, each payslip stores a snapshot of intermediate values (taxable gross income, TER category & rate, PTKP status, BPJS Kesehatan & JP wage bases). The payslip detail dialog (HC and employee) shows a _Formula details_ section with the actual numbers; older payslips without a snapshot do not recalculate tax.

### 6.4. Recruitment & Onboarding

- **Dynamic Manpower Request:** Headcount requests with a single approval (`DIRECT_MANAGER` or `HC_DEPARTMENT`). The list returns `approval_policy`, `requester_manager_name`, and `can_review` (the same reviewer rules as the review endpoint) so the UI shows who the reviewer is and displays Approve/Reject buttons only to those who are allowed.
- **Candidate Pipeline:** `APPLIED` $\rightarrow$ `SCREENING` $\rightarrow$ `INTERVIEW` $\rightarrow$ `OFFERING` $\rightarrow$ `HIRED` / `REJECTED`. Candidates already converted to employees (*Onboarded*) are hidden from the default board after 7 days (still visible via the _Show all onboarded_ toggle or search, without affecting `hired_count`).
- **Candidate Conversion:** The latest offering letter terms (position, base salary, fixed allowances, start date, confirmation deadline, notes) are stored on the candidate and automatically prefill the _Convert to Employee_ form (still editable; base salary must be > 0). The _Convert to Employee_ action copies the applicant's biodata into an active employee, creates a login account, and directs the user to face enrollment.

### 6.5. Notifications & Pragmatic Data Management

- **In-App Notification:** Internal alert notifications (new leave request, leave approval, payslip issued) fetched by the client via regular polling intervals or SSE.
- **Data Deletion Strategy (Hard Delete):** Unused transactional or master data is permanently deleted directly (`DELETE CASCADE`) to keep the database schema easy to maintain at portfolio scale.

### 6.6. AI Features (Python Sidecar, CV Auto-Fill, RAG & Guarded Chatbot)

- **Gateway & Activation:** All AI endpoints go through the Go API (`/api/v1/ai/*`, `/api/v1/public/chat`, `/api/v1/chat`, `/api/v1/public/careers/{companyCode}/cv-parse`). `AI_ENABLED=false` by default so the core HRIS runs without a Gemini key. Internal communication with `ai-service` uses `X-AI-Service-Secret` (constant-time compare), and the sidecar port is not exposed to the host.
- **CV Auto-Fill & Candidate Profile:** On the public careers page, candidates can tap **Auto-fill from CV** (explicit consent, no silent upload, and no file storage in `cv-parse`). PDFs are sent inline to Gemini ($\le$ 15 pages, $\le$ 5 MB); DOCX text is extracted in Python (`python-docx`). Filled fields carry a verification badge, values the user has already typed are never silently overwritten, the form is never auto-submitted, and it is re-validated on the server at `apply` (`profile_source = CV_AI | MANUAL`).
- **RAG Knowledge Base (`pgvector`):** The global `kb_chunks` table (`vector(768)`, no `company_id`, zero PII) stores English documentation chunks (`public/` and `auth/`). The retriever filters `audience` directly in SQL (`public` reads only `public`).
- **LangGraph Chatbot (Public vs Auth):** A floating widget is available on every route (SSE streaming without raw HTML; history is in-memory/`sessionStorage` per session and cleared on logout/role switch). A classifier blocks off-topic requests, prompt injection, and requests for other employees' data (`others_data`) for all roles. In logged-in mode, the `own_data` intent calls at most 3 allow-listed, `GET`-only tools using the caller's bearer token (`X-User-Authorization`), so RBAC (such as blocking Admin from payroll) is still enforced by the Go API.
- **Cost Control, Resilience & Observability:** Per-IP/user rate limits, input/history/output length limits, an ordered model fallback chain with provider cooldown (generic `AI_UNAVAILABLE` for public users; `llm_state` diagnostics for Super Admin only at `GET /api/v1/ai/admin/status`), `AI_DAILY_TOKEN_BUDGET` (resets at 00:00 WIB), and aggregate metrics at `GET /api/v1/ai/usage` (Admin & Super Admin only, counts only, with no content/PII). Security details and evaluation results are recorded in `docs/ai_security_checklist.md`.

### 6.7. HR Lifecycle Extensions (Documents, Contracts, Assets, Offboarding, …)

These additional modules complete the employee lifecycle without changing the Payroll/Tenant/Auth engines:

- **Employee Documents Vault:** Upload PDF/JPG/PNG (max. 5 MB) to R2 per employee; list + presigned-URL preview; hard-delete of the R2 object. HC manages anyone's documents; employees manage only their own (`/employees/me/documents`).
- **Announcements:** Admin/HC CRUD (`announcements`) with categories, pinning, and a notify option; all tenant users read the feed on the dashboard.
- **QR Verification:** When a payslip is finalized or an offering letter is generated, the system stores a unique `verification_code`. The public opens `/verify/:code` (rate-limited) to confirm document authenticity without exposing salary amounts or sensitive PII.
- **Contracts:** HC records contract type (PKWT/PKWTT/PROBATION/INTERNSHIP), period, and an optional PDF; the `GET /contracts/expiring` endpoint provides alerts; employees have read-own access only.
- **Career Movements:** A promotion/mutation/demotion/salary-adjustment timeline + optional decision-letter PDF; audit/history only (does not rewrite active salary components).
- **Company Assets:** Tenant inventory with available/assigned status; Admin/HC assign & return; employees see the assets currently assigned to them in their profile.
- **Disciplinary Records:** HC issues VERBAL/SP1–SP3 with an effective date and optional PDF; employees have read-own access; an in-app notification is sent when issued.
- **Offboarding:** An employee (or Admin/HC on their behalf) submits a resignation → review by the direct manager or HC (`review_note` required on reject) → HC clearance checklist → `complete` deactivates the login account without deleting attendance/payroll history.

## 7. Release Roadmap

### Phase 1: Multi-Tenancy Foundation, Master Data, & Multi-Platform Attendance

- Set up the PostgreSQL database, Docker containers, and tenant middleware in Go.
- Super Admin tenant registration & company master data.
- Employee profile & face vector embedding enrollment (single-face validation).
- Geofence- and face-extraction-based clock-in/out on Web (TF.js) & Flutter (TFLite).
- Daily Go cron worker that marks Alpha at 23:59 WIB.
- Leave requests and approvals.

### Phase 2: Payroll Engine & Indonesian Regulations

- PPh 21 TER scheme master and BPJS percentages with wage caps.
- Go payroll calculator engine (Gross, Alpha Deduction, BPJS, PPh 21 TER).
- Mathematical unit testing of the payroll engine.
- Payroll cycle: draft, review, finalization, and PDF payslip generation to Cloudflare R2.

### Phase 3: Recruitment, Onboarding, & Portfolio Polishing

- Manpower Request module and approval.
- Public job application form & recruitment candidate pipeline.
- Auto-convert Hired candidates into active employees.
- Quarterly KPI module and report data export (Excel/PDF).
- Build the **Quick-Login Switcher** and seed 1–2 months of historical dummy attendance/payroll data.
- Final documentation: README, OpenAPI docs, Docker Compose setup, and a LinkedIn showcase video.
