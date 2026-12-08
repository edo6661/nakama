# AGENTS.md — Nakama HRIS Project Conventions

Petunjuk kerja utama untuk semua Agent AI (Cursor, Antigravity, dan CLI). Selalu ikuti arsitektur dan batasan di bawah ini.

**Git (wajib):** Agent **tidak boleh** membuat commit, push, atau menulis ulang riwayat git (`commit`, `--amend`, `rebase`, `filter-branch`, `reset`, `push`, `tag`) dan tidak boleh menambah trailer `Co-authored-by: Cursor`. Commit dilakukan user sendiri. Detail: `.cursor/rules/git-no-agent-commit.mdc`.

---

## 1. Project Context & Boundaries

- Proyek: **Nakama** (Human Resource Information System multi-company untuk portofolio).
- Acuan Domain Lengkap: Baca file `docs/prd_nakama_hris_portfolio.md`.
- **PRD Diagrams:** Paket Mermaid di `docs/prd_diagrams.md` (arsitektur, RBAC, enrollment, absensi, Alpha/koreksi, cuti, payroll, rekrutmen, notifikasi, Docker, out-of-scope).  
  - Edit diagram **di file itu dulu**; mirror cuplikan penting ke PRD §1.1–1.3 bila arsitektur/lifecycle/face sequence berubah.  
  - Aturan kapan wajib sync: **`docs/prd_diagrams.md` §99** (tabel trigger + prosedur agent + checklist kelengkapan).  
  - Keputusan produk terkunci pasca smoke: `prepare/fixes/00_INDEX.md` — bila bentrok dengan diagram/PRD, update ketiganya.
- Multi-Tenancy Scope:
  - Super Admin: Mengelola tenant/company (`company_id` bernilai NULL).
  - Admin Company: Mengelola akun pengguna dan master data perusahaan. **Dilarang keras melihat atau mengakses data Payroll**.
  - HC (Human Capital): Mengelola data karyawan, absensi, cuti, rekrutmen, dan **Payroll**. Dilarang mengutak-atik master data teknis/admin.
- Aturan Data & Deletions: Gunakan **Direct Hard Delete** dengan foreign key `ON DELETE CASCADE`. Jangan gunakan soft-delete yang rumit.
- Biometrik Wajah: Ekstraksi embedding (vektor float) dilakukan di sisi klien (TensorFlow.js / ML Kit). Backend Go **hanya** menghitung jarak matematika (Cosine Similarity / Euclidean Distance).
- **Homeserver / production deploy:** baca `prepare/infra/00_INDEX.md` lalu **`prepare/infra/03_LIVE_STATE_AND_ROADMAP.md`** (state LIVE + roadmap portfolio), detail di `prepare/infra/01_homeserver_architecture.md`. App root = `/home/fendi/my-apps/nakama` (bukan `/opt/...`); ingress Nakama = Tunnel **akun Edo** (`nakama-pendi`) → NPM HTTP-only → Tailscale `100.68.87.58` (tunnel Pendi untuk app Pendi saja; **jangan** transfer zona `globalindo.tech`). CD: GH Actions + `.env.prod`. Demo DB: cron wipe+seed harian. Ansible hybrid = nanti (`01_…` §12).

---

## 2. Backend Go Standards

- **Arsitektur:** Wajib menerapkan 4-layer Clean Architecture:
  1. `cmd/api/main.go` & `cmd/seed/main.go`
  2. `internal/delivery/http/` (Handler, router, middleware)
  3. `internal/usecase/` (Business logic murni)
  4. `internal/repository/` (SQL queries & R2 integration)
  5. `internal/domain/` (Struct entities & interface definitions)
- **Tenant Scoping:** Setiap query di layer repository yang menyentuh tabel bisnis wajib menyaring `WHERE company_id = ?` yang diekstrak dari JWT context.
- **Kalkulasi Bisnis Penting:**
  - PPh 21 TER: Mengacu pada PP 58/2023 (Kategori A, B, C) dengan pembacaan tarif dari database.
  - BPJS: Menggunakan batas atas upah (cap) resmi untuk BPJS Kesehatan dan JP Ketenagakerjaan.
  - Cron Job Alpha: Scheduler internal Go yang berjalan setiap hari pukul 23:59 WIB.
- **Envelope Response:** Seluruh endpoint wajib mengembalikan struktur JSON konsisten:
  ```json
  {
    "success": true,
    "message": "Deskripsi status",
    "data": {},
    "error": null
  }
  ```

---

## 3. Frontend Standards (React & TypeScript)

- **Arsitektur:** Wajib menerapkan **Feature-Based Architecture** di dalam `src/features/<feature-name>/`:
  - `components/` (UI khusus modul)
  - `hooks/` (Custom hooks untuk TanStack Query & state)
  - `api/` (Fungsi pemanggilan endpoint)
  - `types/` (Interface TypeScript modul)
- **Komponen Shared:** Direktori `src/components/` hanya untuk *atomic primitive UI* (shadcn/ui, buttons, modals, input base).
- **State Management:** Wajib menggunakan TanStack Query (React Query) untuk server state. Hindari fetch data mentah di dalam `useEffect` + `useState`.
- **Form:** Gunakan React Hook Form yang divalidasi dengan Zod schema.
- **UI Language & i18n:** Bahasa default UI adalah **Inggris (Full English)** yang profesional dan konsisten untuk portofolio internasional; **Bahasa Indonesia** tersedia sebagai pilihan (language switcher, disimpan di `localStorage`). Seluruh teks UI (label navigasi, heading, tombol, placeholder, pesan validasi, toast notifikasi, empty/error states, dan halaman auth/modul) memakai **react-i18next** dengan file terjemahan `src/i18n/locales/{en,id}/<namespace>.json` — rencana & urutan eksekusi di `prepare/i18n/`.
  - **Transisi:** sebelum `prepare/i18n/01_…` berstatus `DONE`, tulis teks baru sebagai literal Inggris; sesudahnya **dilarang** menambah string UI hardcoded (wajib key i18n di kedua locale `en` dan `id`).
  - Istilah regulasi lokal Indonesia yang spesifik domain (seperti `PPh 21 TER`, `BPJS Kesehatan`, `BPJS Ketenagakerjaan`, `PTKP`, `NIK`, `NPWP`, `WIB`) **tidak diterjemahkan** di kedua bahasa.
  - Helper bersama (scope `i18n/02` DONE; panduan di `frontend/src/i18n/README.md`): `getApiErrorMessage` (`@/lib/api`), `notify` (`@/lib/notify`, bukan `toast` Sonner langsung), `zodMessage` + `useRevalidateOnLanguageChange` (`@/i18n/zod`), format tanggal via `@/lib/format` (WIB tetap, jangan `toLocale*`/`Intl` mentah).
  - **Guard rail (scope `i18n/11` DONE):** jalankan `npm run i18n:lint` (scanner AST `frontend/scripts/i18n-literals.mjs`) dan `npm run i18n:check` (parity + peringatan key tak terpakai) sebelum selesai; keduanya wajib hijau. Escape hatch `i18n-ignore-next-line` hanya untuk string non-UI dan harus jarang. QA manual EN/ID: `prepare/reminder/05_I18N_SMOKE_TEST.md`.
  - Pesan error backend dipetakan lewat `error.code` di frontend; PDF (slip gaji, offering letter) tetap Inggris; angka IDR tetap `12.000.000` (tanpa `Rp`) di kedua bahasa.
- **Error di Dialog:** `Dialog` memakai `<dialog>` native (top layer) sehingga toast Sonner tertutup. Error submit form dialog **wajib** tampil inline lewat `InlineAlert` (`src/components/ui/inline-alert.tsx`; RHF → `setError('root')`, bersihkan saat edit) — toast hook tetap dipertahankan. Toaster berada di `bottom-right`. Resep: `prepare/fixes/13_dialog_inline_errors_and_toaster.md`.
- **Alasan Reject:** Reject leave/koreksi absensi/manpower wajib lewat `ReasonDialog` (`src/components/ui/reason-dialog.tsx`; trimmed 5–500 karakter, kirim `review_note`; field body tetap `status` untuk koreksi dan `decision` untuk leave/manpower). Tampilkan alasan di sel status lewat `ReasonText` (`src/components/ui/reason-text.tsx`, null-safe, hanya saat `REJECTED`); error field server dipetakan dengan `getApiFieldError(err, 'review_note')`. Approve tetap tanpa alasan. Resep: `prepare/fixes/17_frontend_reject_reason.md`.
- **Format Rupiah:** Tampilan angka IDR memakai `formatIDR` / `formatCompactIDR` dari `src/lib/money.ts` (grouping `12.000.000`, tanpa `Rp`). **Input** nominal IDR wajib memakai `MoneyInput` (`src/components/ui/money-input.tsx`) via RHF `Controller`; nilai form tetap `number`, jangan pakai `type="number"` untuk uang.
- **Aksi Baris Tabel (icon-only):** Aksi per-baris memakai `IconButton` (`src/components/ui/icon-button.tsx`; `label` wajib = teks tooltip + `aria-label` default, boleh override `aria-label` dengan konteks baris, `destructive` untuk reject/cancel/delete) di atas `Tooltip` (`src/components/ui/tooltip.tsx`, `@radix-ui/react-tooltip`, `TooltipProvider` di `app/providers.tsx`) dan `Button size="icon-sm"`. Aksi destruktif tetap lewat dialog konfirmasi/`ReasonDialog`. CTA halaman, tombol footer dialog, dan tombol alur periode payroll tetap bertext. Jangan pakai tooltip di dalam `<dialog>` native. Recipe: `prepare/fixes/19_icon_only_actions_primitives_core.md` (modul inti), `20_…` (sisa modul).
- **Demo Switcher:** Sediakan komponen Quick-Login switcher di halaman login untuk beralih role (Super Admin, Admin, HC, Karyawan) dengan 1 klik.

---

## 4. Testing & Code Style Policy

- **Anti-Overtest:** Unit test **hanya** ditulis untuk jalur perhitungan kritis:
  1. Perhitungan take-home pay modul Payroll (Gaji pokok + tunjangan - potongan alpha - BPJS - PPh 21 TER).
  2. Kalkulasi saldo cuti (ledger leave).
  3. Validasi isolasi data pada middleware tenant context.
  - Lewatkan unit test untuk master data CRUD biasa.
- **Komentar Kode:** Gunakan huruf kecil semua (*lowercase*), singkat, dan jelas (maksimal 1 baris pendek bila memungkinkan). Jelaskan *"mengapa"* aturan tersebut ada (dasar regulasi/logika bisnis/edge case), bukan menjelaskan kode teknis yang sudah jelas.
- **Type Safety:** Hindari penggunaan `any` bila bisa memakai struct DTO, generic, atau interface yang eksplisit (baik di Go maupun TypeScript).
- **Progress Tracking:** Setelah menyelesaikan suatu scope dari `prepare/`, perbarui kolom `Status` menjadi `DONE` di `prepare/00_ROADMAP.md`, tambahkan banner `> **Status:** \`DONE\`` di bagian atas file scope terkait, dan centang seluruh checklist *Definition of Done*.
  - Scope inti build: `prepare/01_…`–`prepare/26_…` (lihat `prepare/00_ROADMAP.md`).
  - Scope perbaikan pasca smoke-test: `prepare/fixes/01_…`–`31_…` (indeks di `prepare/fixes/00_INDEX.md`); setelah selesai, update status di file scope tersebut **dan** baris terkait di `00_INDEX.md` / catatan Fase 8–9 di roadmap.
  - Scope UI enhancement (Fase 12, `prepare/ui-enhancement/`): `00`–`22`, indeks + status di `prepare/ui-enhancement/00_INDEX.md`. Critique (Prompt A) dulu, polish (Prompt B) setelah user menyetujui daftar temuan. Setiap polish wajib diakhiri usulan commit message. Commit tetap oleh user.
- Scope i18n (EN default + ID): `prepare/i18n/01_…`–`11_…` (indeks `prepare/i18n/00_INDEX.md`; Fase 10 roadmap). Scope AI (CV auto-fill, RAG, chatbot, LangGraph): `prepare/ai/01_…`–`08_…` (indeks `prepare/ai/00_INDEX.md`; Fase 11 roadmap). Setiap scope = 1 sesi chat. Agent tidak commit; user yang commit (lihat bagian Git di atas). **Hemat token (i18n `07`+ dan AI):** agent hanya menjalankan cek otomatis (typecheck/build/lint/`rg`/`curl`; AI memakai `AI_FAKE_LLM=true`), tanpa browser/screenshot; QA manual dijalankan user lewat checklist `prepare/reminder/`; baca file besar per rentang baris; checkpoint di ±50% usage — lihat "Efficiency Protocol" di `prepare/i18n/00_INDEX.md` dan `prepare/ai/00_INDEX.md`.
  - Checklist smoke manual (bukan implementasi kode): `prepare/reminder/` — penuh: `02_FULL_FEATURE_SMOKE_TEST.md`; sisa/regresi: `01_SMOKE_TEST_REMAINING.md`. Checklist i18n (`05_I18N_SMOKE_TEST.md`) dan AI (`06_AI_SMOKE_TEST.md`) dibuat oleh scope penutup masing-masing (`prepare/i18n/11_…`, `prepare/ai/08_…`).
  - Status progres semua jalur (fixes `01`–`31`, i18n `01`–`11`, AI `01`–`08`) dirangkum di `prepare/00_ROADMAP.md` (Fase 8–11); keputusan produk terkunci ada di `prepare/fixes/00_INDEX.md`, `prepare/i18n/00_INDEX.md`, `prepare/ai/00_INDEX.md`.

---

## 5. AI Service (Python) — berlaku setelah `prepare/ai/01_…` DONE

- **Lokasi & peran:** service terpisah di `ai-service/` (Python, FastAPI, LangChain, LangGraph, Gemini). Hanya untuk CV auto-fill, RAG, dan chatbot. **Bukan** tempat logika bisnis HRIS dan **tidak** memakai database bisnis langsung kecuali tabel knowledge (`ai_knowledge_chunks`).
- **Gateway:** frontend **tidak pernah** memanggil `ai-service` langsung. Semua lewat Go (`/api/v1/ai/*`, `/api/v1/public/chat`, `/api/v1/chat`, dan `/api/v1/public/careers/*/cv-parse`) yang menerapkan auth/JWT, tenant context, rate limit per IP/user, dan batas ukuran/token. Go mengautentikasi ke `ai-service` lewat shared secret (`AI_SERVICE_SECRET` / header `X-AI-Service-Secret`, constant-time compare).
- **Akses data user:** tool agent hanya memanggil API Go yang sudah ada **dengan bearer token milik user** (read-only), sehingga RBAC dan `company_id` tetap ditegakkan middleware. Dilarang membuat jalur SQL baru di `ai-service` untuk data bisnis.
- **Rahasia:** `GEMINI_API_KEY` dan `AI_SERVICE_SECRET` hanya di env (`.env.example` berisi nama key tanpa nilai). Jangan commit nilai, jangan log isi CV/pertanyaan user (PII).
- **Guardrail wajib:** pertanyaan di luar konteks Nakama ditolak; endpoint public wajib rate limit per IP + batas input/output token; mode public tidak punya tool dan tidak membaca data tenant.
- **Standar kode Python:** type hints penuh, Pydantic untuk DTO, `ruff` + `mypy` untuk lint/typecheck, komentar lowercase singkat (alasan, bukan mekanika), tanpa `Any` bila ada tipe eksplisit.