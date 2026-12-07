# Nakama HRIS — Frontend Web Application

Aplikasi web **Nakama HRIS** berbasis **React 19 + TypeScript + Vite 8**, Tailwind CSS v4 dengan semantic design tokens (dukungan Light & Dark Mode), TanStack Query v5, React Router, React Hook Form + Zod, `@vladmandic/face-api`, Recharts, dan Axios client terketik ketat. Teks antarmuka pengguna (UI copy) tersedia dalam **Bahasa Inggris (default)** dan **Bahasa Indonesia** via `react-i18next` (language switcher di top-bar, login, dan halaman careers; pilihan disimpan di `localStorage` `nakama.lang`). Hanya UI yang diterjemahkan: PDF/ekspor, teks notifikasi dari backend, dan data user tetap apa adanya. Panduan lengkap: [`src/i18n/README.md`](src/i18n/README.md).

## Struktur Direktori

```text
src/
├── app/              # Root providers (QueryClientProvider, ThemeProvider, BrowserRouter, AuthProvider)
├── components/
│   ├── layout/       # AppShell (Sidebar, Topbar, Role Nav, Company Switcher), ThemeProvider, ThemeToggle, LanguageSwitcher
│   └── ui/           # Atomic UI primitives berbasis semantic design tokens
├── features/
│   ├── attendance/   # Webcam Biometric Clock-In/Out (TF.js + GPS), History & Corrections
│   ├── audit-logs/   # Audit Log Viewer: Filter Entity/Action/Tanggal, Pagination & JSON Payload Inspector
│   ├── auth/         # Modul Autentikasi, ProtectedRoute & 1-Click Quick-Login Demo Switcher
│   ├── dashboard/    # Role-Based Analytics Dashboard (Recharts) & Export Excel/PDF Reports
│   ├── employees/    # Direktori Karyawan, Detail Profil, Bank/Pajak PTKP, Gaji (HC-only) & Face Enrollment
│   ├── kpi/          # Target KPI Kuartalan (Total Bobot <= 100%), Input Realisasi & Review Skor Atasan
│   ├── leave/        # Saldo Cuti, Pengajuan Cuti (Auto-Hitung Hari Kerja), Lampiran R2 & Approval Atasan/HC
│   ├── master-data/  # Master Data Organisasi (Admin PT): Branches, Org Structure, Shifts, Holidays, Leave Types & User Roles
│   ├── notifications/# Notification Bell, Unread Counter & Real-Time SSE Stream
│   ├── payroll/      # Payroll Console (HC-Only) & Employee Payslip Viewer (/payroll, /my-payslips)
│   ├── recruitment/  # Manpower Requests, Public Careers (/careers/:companyCode), Kanban Pipeline, Offering & Onboarding
│   └── superadmin/   # Konsol Super Admin: Manajemen Tenant, Settings & Hard Delete CASCADE
├── i18n/             # Setup i18next (EN default, ID switcher), lazy namespaces & locale JSON (lihat src/i18n/README.md)
├── lib/              # HTTP client (apiClient + single-flight 401 refresh interceptor), faceApi loader & helper utils
├── styles/           # globals.css (CSS variables Light/Dark mode & Tailwind theme tokens)
└── types/            # Shared TypeScript interfaces
```

## Autentikasi, RBAC & Quick-Login Demo Switcher

- **Token & Auto-Refresh:** `src/lib/api.ts` menyisipkan `Authorization: Bearer <access_token>` dan menangani `401 Unauthorized` dengan single-flight refresh token ke `/auth/refresh` sebelum mengulang request awal atau mengarahkan ke `/login`.
- **RBAC Navigasi & Route Guard (label menu di bawah ditulis dalam English; versi Indonesia mengikuti `shell.json`):**
  - `SUPER_ADMIN`: `Dashboard` (`/`), `Tenant Companies` (`/superadmin/companies`).
  - `ADMIN`: `Dashboard` (`/`), `Organization Master` (`/master-data`), `Employees` (`/employees`, `/employees/:id` — tanpa tab/data gaji), `Profile` (`/profile`), `Audit Logs` (`/audit-logs`). **Menu dan rute Payroll diblokir (`403 Access Denied`).**
  - `HC`: `Dashboard` (`/`), `Employees` (`/employees`, `/employees/:id` dengan tab Salary), `Attendance` (`/attendance`, `/attendance/manage`), `Leave` (`/leaves`, `/leaves/approvals`), `Payroll` (`/payroll`), `My Payslips` (`/my-payslips`), `Recruitment` (`/recruitment/pipeline`, `/recruitment/manpower`), `KPI` (`/kpi`, `/kpi/team`), `Profile` (`/profile`).
  - `KARYAWAN` / Direct Manager: `Dashboard` (`/`), `Attendance` (`/attendance`), `Leave` (`/leaves`), `My Payslips` (`/my-payslips`), `KPI` (`/kpi`), `Profile` (`/profile`), serta rute manajer (`/attendance/manage`, `/leaves/approvals`, `/recruitment/manpower`, `/kpi/team`) ketika `is_manager === true`.
  - **Public (Unauthenticated):** `/login`, `/careers/:companyCode`.
- **Akun Demo Quick-Login (`src/features/auth/constants/demoAccounts.ts`, password: `Password123!`):**
  - `superadmin@nakama.id` — Super Admin
  - `admin@nakamatech.id` — Company Admin (No Payroll Access)
  - `hc@nakamatech.id` — Human Capital (HC)
  - `manager@nakamatech.id` — Direct Manager
  - `karyawan@nakamatech.id` — Employee (tanpa face enrollment awal agar siap diuji langsung)

## Menjalankan Secara Lokal

1. Salin variabel lingkungan contoh:
   ```bash
   cp .env.example .env
   ```
2. Install dependensi dan jalankan dev server:
   ```bash
   npm install
   npm run dev
   ```

## Scripts

- `npm run dev` — Menjalankan Vite dev server (`http://localhost:5173`)
- `npm run typecheck` — Pemeriksaan tipe TypeScript ketat (`tsc -b --noEmit`)
- `npm run lint` — Menjalankan `oxlint`
- `npm run i18n:check` — Validasi parity key, placeholder `{{var}}`, nilai kosong & plural suffix (`en` vs `id`), plus peringatan key yang tidak dipakai di `src`
- `npm run i18n:lint` — Guard rail teks hardcoded: gagal bila ada teks UI literal (JSX text, `aria-label`/`title`/`placeholder`/`alt`/`label`, toast, `confirm`, pesan Zod, nama seri chart). Whitelist istilah regulasi/brand ada di `scripts/i18n-literals.mjs`
- `npm run build` — Typecheck + production build ke `dist/`
- `npm run preview` — Preview hasil build produksi secara lokal
