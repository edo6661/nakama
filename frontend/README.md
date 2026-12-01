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
│   └── auth/       # Modul Autentikasi, ProtectedRoute & 1-Click Quick-Login Demo Switcher
│       ├── api/
│       ├── components/
│       ├── constants/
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
  - `HC`: `Dashboard`, `Employees`, `Attendance` (`/attendance`), `Leave` (`/leaves`), `Payroll` (`/payroll`), `Recruitment` (`/recruitment/pipeline`), `KPI` (`/kpi`).
  - `KARYAWAN` / Manager: `Dashboard`, `My Attendance` (`/attendance`), `Leave` (`/leaves`), `My Payslips` (`/my-payslips`), `KPI` (`/kpi`), `Team Approvals` (`/leaves/approvals`).
- **Akun Demo Quick-Login (`src/features/auth/constants/demoAccounts.ts`, password: `Password123!`):**
  - `superadmin@nakama.id` — Super Admin
  - `admin@nakamatech.id` — Company Admin (No Payroll Access)
  - `hc@nakamatech.id` — Human Capital (HC)
  - `manager@nakamatech.id` — Direct Manager
  - `karyawan@nakamatech.id` — Employee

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
