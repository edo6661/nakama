# Panduan CI/CD & Persiapan Deployment — Nakama HRIS

Dokumen ini merangkum pipeline CI/CD yang sudah disiapkan di repositori dan daftar hal yang perlu Anda siapkan sebelum melakukan deployment ke environment production.

---

## 1. File CI/CD & Production yang Sudah Disiapkan

| File | Fungsi |
| :--- | :--- |
| [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) | CI otomatis pada PR ke `main` & push ke branch selain `main`: Go (`vet`, `test -race`, `build`), React/TS (`typecheck`, `lint`, `i18n:check`, `i18n:lint`, `build`), Python AI (`ruff`, `mypy`, startup/production guard check), serta validasi Compose & build 3 Docker image. |
| [`.github/workflows/cd.yml`](../.github/workflows/cd.yml) | CD otomatis pada push ke `main` (atau manual `workflow_dispatch`): menjalankan seluruh CI checks terlebih dahulu, mem-push image `backend`, `frontend`, dan `ai-service` ke **GHCR (`ghcr.io`)**, dan (opsional jika diaktifkan) otomatis deploy ke VPS via SSH, menjalankan `migrate up`, lalu memverifikasi `/api/v1/health`. |
| [`docker-compose.prod.yml`](../docker-compose.prod.yml) | Orkestrasi Compose khusus production berbasis image GHCR, port DB/AI tertutup dari publik, `APP_ENV=production`, healthcheck untuk semua service, log rotation, serta fail-fast jika secret wajib belum diisi. |
| [`.env.prod.example`](../.env.prod.example) | Template environment variable production untuk ditaruh sebagai `.env.prod` di server/platform deploy. |
| [`backend/Dockerfile`](../backend/Dockerfile) & [`backend/.dockerignore`](../backend/.dockerignore) | Image production Go (non-root `appuser`, menyertakan binary `/app/api` dan `/app/seed` untuk seeding idempotent di server). |
| [`frontend/Dockerfile`](../frontend/Dockerfile) | Mendukung build-time args `VITE_API_BASE_URL`, `VITE_AI_MAX_INPUT_CHARS`, dan `VITE_AI_MAX_HISTORY_MESSAGES`. |

---

## 2. Yang Harus Anda Siapkan Sebelum Deploy

### A. Git & GitHub Repository
1. **Rapikan working tree lokal** sebelum commit/push:
   - Pastikan branch fitur (saat ini `design/ui-polish`) di-review, di-commit oleh Anda sendiri, dan di-merge ke `main`.
   - Pastikan `.env` dan `.env.prod` **tidak pernah** ter-commit ke Git.
   - Pastikan `ai-service/knowledge/**/*.md` ikut ter-commit (dipakai CI dan `COPY knowledge` di Dockerfile). `.git/info/exclude` tidak boleh lagi memuat `*.md`.
2. **Buat / hubungkan GitHub remote**:
   - Saat ini `git remote -v` masih kosong; tambahkan remote repository GitHub Anda dan push `main`.
3. **Atur GitHub Repository Variables & Secrets** (*Settings → Secrets and variables → Actions*):
   - **Repository Variables (`vars`) — wajib untuk Frontend image build:**
     - `VITE_API_BASE_URL`: URL publik API backend Anda, mis. `https://api.domainanda.com/api/v1` (atau `https://hris.domainanda.com/api/v1` jika di-proxy pada domain yang sama).
     - Opsional: `VITE_AI_MAX_INPUT_CHARS` (default `500`), `VITE_AI_MAX_HISTORY_MESSAGES` (default `6`).
   - **Repository Variables & Secrets — hanya jika ingin auto-deploy ke VPS dari `cd.yml`:**
     - `vars.VPS_DEPLOY_ENABLED` = `true` (jika belum diisi/bukan `true`, CD hanya push image ke GHCR).
     - `vars.VPS_APP_DIR` = `/opt/nakama-hris` (default).
     - `vars.VPS_PORT` = `22` (default).
     - `secrets.VPS_HOST` = IP atau hostname VPS.
     - `secrets.VPS_USER` = user SSH pada VPS (punya akses Docker).
     - `secrets.VPS_SSH_KEY` = private key SSH untuk deploy.
   - **Visibilitas GHCR Package:**
     - Jika repo bersifat private, buat PAT (`read:packages`) dan simpan di `.env.prod` VPS (`GHCR_USERNAME` & `GHCR_PULL_TOKEN`), atau ubah visibilitas package GHCR menjadi Public jika aman untuk portofolio.

### B. Infrastruktur & Domain (Wajib HTTPS!)
1. **Server / Platform Target:**
   - **Opsi termudah & penuh fitur (rekomendasi untuk stack ini):** 1 VPS Linux (Docker + Docker Compose v2) karena langsung mencakup PostgreSQL `pgvector:pg16`, Go API (termasuk cron harian `23:59 WIB`), Nginx Frontend, dan AI Sidecar Python dalam satu private network.
   - *(Jika memakai PaaS terpisah seperti Vercel + Railway/Render: pastikan `VITE_API_BASE_URL` mengarah ke URL backend, backend terhubung ke Postgres dengan ekstensi `pgvector`, dan `ai-service` berjalan di private network karena hanya Go yang boleh memanggilnya.)*
2. **HTTPS / TLS (Wajib untuk Absensi):**
   - Browser memblokir **Kamera (Face Enrollment & Biometric Clock-In)** dan **GPS Geolocation** pada origin HTTP non-localhost.
   - Siapkan domain/subdomain dan TLS (via **Nginx + Certbot**, **Caddy**, atau **Cloudflare Tunnel / Reverse Proxy**).
3. **Konfigurasi Reverse Proxy untuk SSE:**
   - Endpoint notifikasi (`/api/v1/notifications/stream`) dan AI streaming (`/api/v1/chat`, `/api/v1/public/chat`) memakai **Server-Sent Events (SSE)**.
   - Jika memakai Nginx di depan backend, matikan buffering pada lokasi API/SSE (`proxy_buffering off;`, `proxy_read_timeout 3600s;`) agar event real-time tidak tertahan.
   - Pastikan `TRUSTED_PROXIES` di `.env.prod` mencakup IP/CIDR reverse proxy agar rate limiter AI membaca IP klien asli (`X-Forwarded-For`), bukan IP proxy.

### C. Object Storage (Cloudflare R2)
Backend Go **wajib** bisa terhubung ke R2 saat `APP_ENV=production` (startup akan *fail-fast* bila kredensial R2 tidak valid atau masih memakai `minioadmin`):
1. Buat **Bucket** di Cloudflare R2 (mis. `nakama-hris`).
2. Buat **R2 API Token** (izin *Object Read & Write* khusus bucket tersebut) → catat `R2_ACCESS_KEY_ID` dan `R2_SECRET_ACCESS_KEY`.
3. Catat `R2_ENDPOINT`: `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`.
4. **(Setelah domain ada) CORS Policy pada Bucket R2** untuk origin frontend production (`https://hris.domainanda.com`) dengan method `GET, HEAD` agar preview/unduh file presigned URL (CV, foto absensi, slip gaji PDF) berjalan mulus di browser. Upload tetap lewat backend, jadi CORS hanya untuk GET.

### D. Secret & Environment Production (`.env.prod` di Server)
Salin `.env.prod.example` menjadi `.env.prod` di VPS (`chmod 600 .env.prod`) dan isi nilai kuat:
- `DB_PASSWORD`: password acak kuat untuk PostgreSQL.
- `JWT_ACCESS_SECRET` dan `JWT_REFRESH_SECRET`: masing-masing string acak unik ≥ 32 karakter (harus berbeda satu sama lain).
- `CORS_ALLOWED_ORIGINS`: URL frontend HTTPS persis tanpa trailing slash (`https://hris.domainanda.com`).
- `FRONTEND_BASE_URL`: origin frontend publik yang sama (tanpa trailing slash); dipakai QR verify di offering letter / payslip PDF.
- `R2_*`: kredensial Cloudflare R2 di atas.

### E. Database Migration, Portfolio Seeder & AI Sidecar
1. **Inisialisasi pertama di server:**
   - Jalankan migration `000001`–`000019` (`cd.yml` sudah menjalankan `migrate up` otomatis bila auto-deploy VPS aktif).
   - *(Opsional untuk showcase portofolio)* Jalankan seeder demo 1 kali dari container backend:
     ```bash
     docker compose -f docker-compose.prod.yml --env-file .env.prod exec backend /app/seed
     ```
     Reset paksa (wipe bisnis + seed ulang): `/app/seed --reset` atau `SEED_RESET=true`. Di homeserver portfolio, cron harian memakai `scripts/demo-daily-reset.sh` (lihat `prepare/infra/01_homeserver_architecture.md` §10). **Catatan:** CD hanya sync compose + migrations — file `scripts/` harus di-copy manual ke VPS bila belum ada.
     > **Catatan Keamanan:** Seeder membuat akun demo (`superadmin@nakama.id`, `admin@nakamatech.id`, `hc@nakamatech.id`, dll.) dengan password `Password123!` yang selaras dengan *Quick-Login Demo Switcher*. Ini cocok untuk **portfolio demo**, tetapi **jangan** dijalankan jika deployment ditujukan untuk data perusahaan sungguhan.
2. **Jika mengaktifkan AI (`AI_ENABLED=true`):**
   - Siapkan `GEMINI_API_KEY` dari Google AI Studio.
   - Generate `AI_SERVICE_SECRET` (acak ≥ 32 karakter; nilai sama dipakai Go dan `ai-service`).
   - Pastikan `AI_FAKE_LLM=false` (aplikasi menolak boot jika `true` di `APP_ENV=production`).
   - Setelah deploy & migration selesai, jalankan ingest knowledge base 1 kali (atau set `AI_AUTO_INGEST=true`):
     ```bash
     docker compose -f docker-compose.prod.yml --env-file .env.prod exec ai-service python -m app.rag.ingest
     ```
   - *(Disarankan)* Buat role Postgres least-privilege `ai_reader` & `ai_writer` sesuai panduan di `README.md`.
   - Container `ai-service` memakai compose profile `ai`: otomatis ikut jalan bila `AI_ENABLED=true` di `.env.prod`. Kalau AI mati, container tidak dibuat (hemat RAM). Untuk perintah manual tambahkan `COMPOSE_PROFILES=ai`.

---

## 3. Deploy ke VPS Bersama (Portfolio) — Checklist Singkat

### Variable & secret yang harus diisi

| Lokasi | Nama | Isi |
| :--- | :--- | :--- |
| GitHub → Variables | `VITE_API_BASE_URL` | `https://hris.domainanda.com/api/v1` (wajib; build gagal bila kosong) |
| GitHub → Variables | `VPS_DEPLOY_ENABLED` | `true` |
| GitHub → Variables | `VPS_APP_DIR`, `VPS_PORT` | opsional (default `/opt/nakama-hris`, `22`) |
| GitHub → Secrets | `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY` | IP/host VPS, user deploy, private key SSH |
| GitHub → Environments | `production` | buat environment ini |
| VPS `.env.prod` | `IMAGE_PREFIX` | `ghcr.io/<username-huruf-kecil>/<nama-repo>` |
| VPS `.env.prod` | `DB_PASSWORD`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | `openssl rand -hex 32` (tiga nilai berbeda) |
| VPS `.env.prod` | `CORS_ALLOWED_ORIGINS` | `https://hris.domainanda.com` |
| VPS `.env.prod` | `FRONTEND_BASE_URL` | `https://hris.domainanda.com` (QR verify PDF) |
| VPS `.env.prod` | `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | dari Cloudflare R2 |
| VPS `.env.prod` | `APP_PORT`, `FRONTEND_PORT` | ganti bila `8080`/`3000` sudah dipakai di VPS teman |
| VPS `.env.prod` | `GHCR_USERNAME`, `GHCR_PULL_TOKEN` | hanya bila package GHCR private (PAT `read:packages`) |
| VPS `.env.prod` | `AI_ENABLED`, `AI_SERVICE_SECRET`, `GEMINI_API_KEY` | hanya bila AI diaktifkan |

### Reverse proxy (Caddy, satu domain)
```
hris.domainanda.com {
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
Sesuaikan port bila `APP_PORT`/`FRONTEND_PORT` diubah. `flush_interval -1` menjaga SSE (notifikasi dan chat AI) tidak tertahan. Bila VPS teman memakai Nginx, ikuti catatan buffering di bagian B.3.

### Urutan deploy pertama
1. Di VPS: buat folder `VPS_APP_DIR` (milik user deploy), salin `.env.prod.example` jadi `.env.prod`, `chmod 600`, isi nilai, lalu pasang site block proxy dan DNS.
2. Di GitHub: isi variables, secrets dan environment `production`.
3. Jalankan workflow CD manual (`workflow_dispatch`) dengan `deploy_vps=false` untuk memastikan image masuk ke GHCR.
4. Jalankan lagi dengan `deploy_vps=true`, lalu `exec backend /app/seed` bila ingin akun demo.
5. Uji di browser (HTTPS): login, absensi wajah, upload selfie, unduh slip gaji.

### Backup (disarankan, VPS bukan milik sendiri)
Cron harian di VPS, simpan salinan di luar server (mis. R2 atau laptop):
```bash
docker exec nakama_postgres pg_dump -U nakama nakama_hris | gzip > /opt/nakama-hris/backup-$(date +%F).sql.gz
```
Rollback aplikasi: set `IMAGE_TAG` ke sha sebelumnya di shell lalu jalankan `docker compose -f docker-compose.prod.yml --env-file .env.prod up -d`.
