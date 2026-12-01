# Nakama HRIS — Frontend Web Application

Aplikasi web **Nakama HRIS** berbasis **React + TypeScript + Vite**, Tailwind CSS v4 dengan semantic design tokens (dukungan Light & Dark Mode), TanStack Query, React Router, React Hook Form + Zod, dan Axios client terketik ketat. Seluruh teks antarmuka pengguna (UI copy) ditulis dalam **Bahasa Inggris** yang konsisten sesuai aturan proyek.

## Struktur Direktori

```text
src/
├── app/            # Root providers (QueryClientProvider, ThemeProvider, BrowserRouter, AuthProvider)
├── components/
│   ├── layout/     # AppShell (Sidebar, Topbar, Role Nav, Company Switcher), ThemeProvider, ThemeToggle
│   └── ui/         # Atomic UI primitives berbasis semantic design tokens
├── features/
│   ├── audit-logs/ # Audit Log Viewer: Filter Entity/Action/Tanggal, Pagination & JSON Payload Inspector
│   │   ├── api/
│   │   ├── components/
│   │   ├── hooks/
│   │   └── types/
│   ├── auth/       # Modul Autentikasi, ProtectedRoute & 1-Click Quick-Login Demo Switcher
│   │   ├── api/
│   │   ├── components/
│   │   ├── constants/
│   │   ├── hooks/
│   │   └── types/
│   ├── master-data/# Master Data Organisasi (Admin PT): Branches, Org Structure, Shifts, Holidays, Leave Types & User Roles
│   │   ├── api/
│   │   ├── components/
│   │   ├── hooks/
│   │   └── types/
│   ├── payroll/    # Payroll Console (HC-Only) & Employee Payslip Viewer (/payroll, /my-payslips)
│   │   ├── api/
│   │   ├── components/
│   │   ├── hooks/
│   │   └── types/
│   └── superadmin/ # Konsol Super Admin: Manajemen Tenant, Settings & Hard Delete CASCADE
│       ├── api/
│       ├── components/
│       ├── hooks/
│       └── types/
├── lib/            # HTTP client (apiClient + single-flight 401 refresh interceptor) & helper utils
├── styles/         # globals.css (CSS variables Light/Dark mode & Tailwind theme tokens)
└── types/          # Shared TypeScript interfaces
```

## Autentikasi, RBAC & Quick-Login Demo Switcher

- **Token & Auto-Refresh:** `src/lib/api.ts` menyisipkan `Authorization: Bearer <access_token>` dan menangani `401 Unauthorized` dengan single-flight refresh token ke `/auth/refresh` sebelum mengulang request awal atau mengarahkan ke `/login`.
- **RBAC Navigasi & Route Guard (UI Full English):**
  - `SUPER_ADMIN`: `Dashboard`, `Tenant Companies` (`/superadmin/companies`).
  - `ADMIN`: `Dashboard`, `Organization Master` (`/master-data`), `Employees` (`/employees`), `Audit Logs` (`/audit-logs`). **Menu dan rute Payroll diblokir (`403 Access Denied`).**
  - `HC`: `Dashboard`, `Employees`, `Attendance` (`/attendance`), `Leave` (`/leaves`), `Payroll` (`/payroll`), `My Payslips` (`/my-payslips`), `Recruitment` (`/recruitment/pipeline`), `KPI` (`/kpi`).
  - `KARYAWAN` / Manager: `Dashboard`, `My Attendance` (`/attendance`), `Leave` (`/leaves`), `My Payslips` (`/my-payslips`), `KPI` (`/kpi`), `Team Approvals` (`/leaves/approvals`).
- **Akun Demo Quick-Login (`src/features/auth/constants/demoAccounts.ts`, password: `Password123!`):**
  - `superadmin@nakama.id` — Super Admin
  - `admin@nakamatech.id` — Company Admin (No Payroll Access)
  - `hc@nakamatech.id` — Human Capital (HC)
  - `manager@nakamatech.id` — Direct Manager
  - `karyawan@nakamatech.id` — Employee

## Konsol Super Admin (`/superadmin/companies`)

- **Akses:** Dilindungi `ProtectedRoute` (`requireSuperAdmin`) dan terhubung dari sidebar `SUPER_ADMIN`.
- **Manajemen Tenant:** Ringkasan metrik (*Total Tenants*, *Total Registered Accounts*), pencarian ter-debounce, pembuatan perusahaan baru beserta akun Company Admin awal, konfigurasi `company_settings` (`work_days_per_week`, `face_similarity_threshold`, `payroll_cutoff_day`, `manpower_approval_policy`), dan konfirmasi hard-delete (`CASCADE`) dengan input verifikasi kode perusahaan.

## Master Data Organisasi & Audit Logs (`/master-data`, `/audit-logs`)

- **Akses:** Dilindungi `ProtectedRoute` (`allowedRoles={['ADMIN']}`) dan terhubung dari sidebar `ADMIN` (tanpa akses rute/menu Payroll).
- **Master Data (`/master-data`):** 6 tab CRUD tervalidasi Zod + TanStack Query (termasuk penanganan ramah `409 Conflict`): **Branches** (koordinat geofence lat/lng, radius >= 10m, preset demo Jakarta, dan preview Google Maps), **Departments & Positions** (filter jabatan per departemen), **Shifts** (`HH:MM` & toleransi telat), **Holidays** (filter tahun & kategori National/Company), **Leave Types** (kuota tahunan default), dan **User Roles** (assign user, ubah role `ADMIN`/`HC`/`KARYAWAN`, cabut akses).
- **Audit Logs (`/audit-logs`):** Tabel riwayat aktivitas immutable per perusahaan dengan filter `entity`, `action`, rentang tanggal (`from`/`to`), pagination (`20`/`50`/`100`), badge aksi semantik, dan dialog inspeksi `payload` JSON terformat.

## Payroll Console & Employee Payslips (`/payroll`, `/my-payslips`)

- **Akses RBAC Ketat:** `/payroll` khusus role `HC` (`allowedRoles={['HC']}`); `/my-payslips` untuk `HC` dan `KARYAWAN` (`allowedRoles={['HC', 'KARYAWAN']}`). Role `ADMIN` ditolak dengan `403 Access Denied` serta tidak memiliki menu Payroll di sidebar.
- **Konsol HC (`/payroll`):** Pembuatan periode bulanan (`CreatePeriodDialog` dengan React Hook Form + Zod), stepper siklus `DRAFT -> CALCULATED -> REVIEWED_BY_HC -> FINALIZED`, kalkulasi gaji massal (Alpha, BPJS Kesehatan/TK Cap, PPh 21 TER PP 58/2023), 4 kartu ringkasan finansial, tabel rincian karyawan (`tabular-nums`), modal inspeksi komponen gaji, dialog konfirmasi finalisasi (*immutable snapshot*), serta unduh PDF via presigned URL Cloudflare R2.
- **Self-Service (`/my-payslips`):** Daftar slip gaji pribadi berstatus `FINALIZED`, filter tahun, kartu ringkasan slip terbaru, modal rincian Pendapatan vs Potongan, dan unduh PDF Slip Gaji.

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
- `npm run build` — Typecheck + production build ke `dist/`
- `npm run preview` — Preview hasil build produksi secara lokal
