# CI/CD & Production Deployment — Nakama HRIS

This document summarizes the repository CI/CD pipelines and what you need before deploying to production.

---

## 1. CI/CD & Production Files

| File | Purpose |
| :--- | :--- |
| [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) | CI on PRs to `main` and pushes to non-`main` branches: Go (`vet`, `test -race`, `build`), React/TS (`typecheck`, `lint`, `i18n:check`, `i18n:lint`, `build`), Python AI (`ruff`, `mypy`, startup/production guard), plus Compose validation and builds of all three Docker images. |
| [`.github/workflows/cd.yml`](../.github/workflows/cd.yml) | CD on push to `main` (or manual `workflow_dispatch`): runs full CI, pushes `backend`, `frontend`, and `ai-service` images to **GHCR (`ghcr.io`)**, and optionally deploys to a VPS over SSH, runs `migrate up`, then checks `/api/v1/health`. |
| [`docker-compose.prod.yml`](../docker-compose.prod.yml) | Production Compose stack using GHCR images, DB/AI ports closed to the public, `APP_ENV=production`, healthchecks, log rotation, and fail-fast when required secrets are missing. |
| [`.env.prod.example`](../.env.prod.example) | Production environment template to copy as `.env.prod` on the deploy host. |
| [`backend/Dockerfile`](../backend/Dockerfile) & [`backend/.dockerignore`](../backend/.dockerignore) | Production Go image (non-root `appuser`, binaries `/app/api` and `/app/seed` for idempotent seeding). |
| [`frontend/Dockerfile`](../frontend/Dockerfile) | Supports build-time args `VITE_API_BASE_URL`, `VITE_AI_MAX_INPUT_CHARS`, and `VITE_AI_MAX_HISTORY_MESSAGES`. |

---

## 2. What to Prepare Before Deploy

### A. Git & GitHub Repository
1. **Keep the working tree clean** before commit/push:
   - Merge reviewed feature work into `main` yourself.
   - Never commit `.env` or `.env.prod`.
   - Keep `ai-service/knowledge/**/*.md` in git (CI and the Dockerfile `COPY knowledge` depend on them). Do not exclude `*.md` in `.git/info/exclude`.
2. **Connect the GitHub remote** and push `main`.
3. **Configure GitHub Repository Variables & Secrets** (*Settings → Secrets and variables → Actions*):
   - **Repository Variables (`vars`) — required for the frontend image build:**
     - `VITE_API_BASE_URL`: public backend API URL, e.g. `https://api.example.com/api/v1` (or `https://hris.example.com/api/v1` if proxied on the same host).
     - Optional: `VITE_AI_MAX_INPUT_CHARS` (default `500`), `VITE_AI_MAX_HISTORY_MESSAGES` (default `6`).
   - **Variables & Secrets — only if auto-deploy to a VPS from `cd.yml`:**
     - `vars.VPS_DEPLOY_ENABLED` = `true` (if unset/not `true`, CD only pushes images to GHCR).
     - `vars.VPS_APP_DIR` = `/opt/nakama-hris` (default).
     - `vars.VPS_PORT` = `22` (default).
     - `secrets.VPS_HOST` = VPS IP or hostname.
     - `secrets.VPS_USER` = SSH user with Docker access.
     - `secrets.VPS_SSH_KEY` = SSH private key for deploy.
   - **GHCR package visibility:**
     - For a private repo, create a PAT (`read:packages`) and store it on the VPS `.env.prod` (`GHCR_USERNAME` & `GHCR_PULL_TOKEN`), or make the GHCR package Public if that is acceptable for a portfolio demo.

### B. Infrastructure & Domain (HTTPS required)
1. **Target server / platform:**
   - **Recommended for this stack:** one Linux VPS (Docker + Docker Compose v2) so PostgreSQL `pgvector:pg16`, the Go API (including the daily `23:59 WIB` cron), Nginx frontend, and the Python AI sidecar share one private network.
   - *(If using split PaaS such as Vercel + Railway/Render: point `VITE_API_BASE_URL` at the backend, connect the backend to Postgres with `pgvector`, and keep `ai-service` on a private network — only Go may call it.)*
2. **HTTPS / TLS (required for attendance):**
   - Browsers block **camera** (face enrollment & biometric clock-in) and **GPS geolocation** on non-localhost HTTP origins.
   - Provide a domain/subdomain and TLS (via **Nginx + Certbot**, **Caddy**, or **Cloudflare Tunnel / reverse proxy**).
3. **Reverse proxy for SSE:**
   - Notification (`/api/v1/notifications/stream`) and AI streaming (`/api/v1/chat`, `/api/v1/public/chat`) use **Server-Sent Events (SSE)**.
   - If Nginx sits in front of the API, disable buffering on API/SSE locations (`proxy_buffering off;`, `proxy_read_timeout 3600s;`) so realtime events are not held.
   - Set `TRUSTED_PROXIES` in `.env.prod` to the proxy IP/CIDR so AI rate limits see the real client IP (`X-Forwarded-For`), not the proxy.

### C. Object Storage (Cloudflare R2)
The Go backend **must** reach R2 when `APP_ENV=production` (startup fail-fast if R2 credentials are invalid or still use `minioadmin`):
1. Create an **R2 bucket** (e.g. `nakama-hris`).
2. Create an **R2 API token** (Object Read & Write for that bucket) → record `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`.
3. Record `R2_ENDPOINT`: `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`.
4. **(Once the domain exists)** set a **CORS policy** on the bucket for the production frontend origin (`https://hris.example.com`) with methods `GET, HEAD` so presigned preview/download (CVs, attendance photos, payslip PDFs) works in the browser. Uploads still go through the backend, so CORS is only needed for GET.

### D. Production Secrets (`.env.prod` on the server)
Copy `.env.prod.example` to `.env.prod` on the VPS (`chmod 600 .env.prod`) and fill strong values:
- `DB_PASSWORD`: strong random PostgreSQL password.
- `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`: unique random strings ≥ 32 characters each (must differ).
- `CORS_ALLOWED_ORIGINS`: exact HTTPS frontend URL without trailing slash (`https://hris.example.com`).
- `FRONTEND_BASE_URL`: same public frontend origin (no trailing slash); used for QR verify links in offering letters / payslip PDFs.
- `R2_*`: Cloudflare R2 credentials above.

### E. Database Migration, Portfolio Seeder & AI Sidecar
1. **First-time server init:**
   - Run migrations `000001`–`000029` (`cd.yml` already runs `migrate up` when VPS auto-deploy is enabled).
   - *(Optional for a portfolio showcase)* run the demo seeder once from the backend container:
     ```bash
     docker compose -f docker-compose.prod.yml --env-file .env.prod exec backend /app/seed
     ```
     Force reset (wipe business data + reseed): `/app/seed --reset` or `SEED_RESET=true`. On a portfolio homeserver, a daily cron may invoke the same command on the VPS.
     > **Security note:** The seeder creates demo accounts (`superadmin@nakama.id`, `admin@nakamatech.id`, `hc@nakamatech.id`, etc.) with password `Password123!`, matching the Quick-Login demo switcher. Suitable for a **portfolio demo** — do **not** run this against real company data.
2. **If enabling AI (`AI_ENABLED=true`):**
   - Provide `GEMINI_API_KEY` from Google AI Studio.
   - Generate `AI_SERVICE_SECRET` (random ≥ 32 characters; same value for Go and `ai-service`).
   - Keep `AI_FAKE_LLM=false` (boot is refused when `true` under `APP_ENV=production`).
   - After deploy & migration, ingest the knowledge base once (or set `AI_AUTO_INGEST=true`):
     ```bash
     docker compose -f docker-compose.prod.yml --env-file .env.prod exec ai-service python -m app.rag.ingest
     ```
   - *(Recommended)* Create least-privilege Postgres roles `ai_reader` & `ai_writer` as described in `README.md`.
   - The `ai-service` container uses Compose profile `ai`: it starts automatically when `AI_ENABLED=true` in `.env.prod`. When AI is off, the container is not created (saves RAM). For manual commands add `COMPOSE_PROFILES=ai`.

---

## 3. Shared VPS Deploy (Portfolio) — Short Checklist

### Variables & secrets to fill

| Location | Name | Value |
| :--- | :--- | :--- |
| GitHub → Variables | `VITE_API_BASE_URL` | `https://hris.example.com/api/v1` (required; build fails if empty) |
| GitHub → Variables | `VPS_DEPLOY_ENABLED` | `true` |
| GitHub → Variables | `VPS_APP_DIR`, `VPS_PORT` | optional (defaults `/opt/nakama-hris`, `22`) |
| GitHub → Secrets | `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY` | VPS host, deploy user, SSH private key |
| GitHub → Environments | `production` | create this environment |
| VPS `.env.prod` | `IMAGE_PREFIX` | `ghcr.io/<lowercase-username>/<repo-name>` |
| VPS `.env.prod` | `DB_PASSWORD`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | `openssl rand -hex 32` (three distinct values) |
| VPS `.env.prod` | `CORS_ALLOWED_ORIGINS` | `https://hris.example.com` |
| VPS `.env.prod` | `FRONTEND_BASE_URL` | `https://hris.example.com` (QR verify PDFs) |
| VPS `.env.prod` | `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | from Cloudflare R2 |
| VPS `.env.prod` | `APP_PORT`, `FRONTEND_PORT` | change if `8080`/`3000` are already taken |
| VPS `.env.prod` | `GHCR_USERNAME`, `GHCR_PULL_TOKEN` | only if the GHCR package is private (PAT `read:packages`) |
| VPS `.env.prod` | `AI_ENABLED`, `AI_SERVICE_SECRET`, `GEMINI_API_KEY` | only when AI is enabled |

### Reverse proxy (Caddy, single domain)
```
hris.example.com {
    handle /api/* {
        reverse_proxy 127.0.0.1:8080 {
            flush_interval -1
        }
    }
    handle {
        reverse_proxy 127.0.0.1:3000
    }
}
```
Adjust ports if `APP_PORT` / `FRONTEND_PORT` change. `flush_interval -1` keeps SSE (notifications and AI chat) from buffering. If the host uses Nginx, follow the buffering notes in section B.3.

### First deploy sequence
1. On the VPS: create `VPS_APP_DIR` (owned by the deploy user), copy `.env.prod.example` to `.env.prod`, `chmod 600`, fill values, then install the proxy site block and DNS.
2. On GitHub: set variables, secrets, and the `production` environment.
3. Run the CD workflow manually (`workflow_dispatch`) with `deploy_vps=false` to confirm images land in GHCR.
4. Run again with `deploy_vps=true`, then `exec backend /app/seed` if you want demo accounts.
5. Smoke-test in the browser over HTTPS: login, face attendance, selfie upload, payslip download.

### Backup (recommended on a shared VPS)
Daily cron on the VPS; store copies off-box (e.g. R2 or a laptop):
```bash
docker exec nakama_postgres pg_dump -U nakama nakama_hris | gzip > /opt/nakama-hris/backup-$(date +%F).sql.gz
```
App rollback: set `IMAGE_TAG` to a previous sha in the shell, then `docker compose -f docker-compose.prod.yml --env-file .env.prod up -d`.
