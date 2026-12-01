# Nakama HRIS — Frontend Web Application

Aplikasi web **Nakama HRIS** berbasis **React + TypeScript + Vite**, Tailwind CSS v4 dengan semantic design tokens (dukungan Light & Dark Mode), TanStack Query, React Router, React Hook Form + Zod, dan Axios client terketik ketat.

## Struktur Direktori

```text
src/
├── app/            # Root providers (QueryClientProvider, ThemeProvider, BrowserRouter)
├── components/
│   ├── layout/     # AppShell (Sidebar, Topbar), ThemeProvider, ThemeToggle
│   └── ui/         # Atomic UI primitives berbasis semantic design tokens
├── features/       # Feature-Based modules (api, components, hooks, types)
├── lib/            # HTTP client (apiClient + ApiEnvelope<T>) dan helper utils (cn)
├── styles/         # globals.css (CSS variables Light/Dark mode & Tailwind theme tokens)
└── types/          # Shared TypeScript interfaces
```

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
