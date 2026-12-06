# Nakama HRIS Frontend i18n Guide

Internationalization uses `i18next`, `react-i18next`, and `i18next-resources-to-backend` with lazy code-split JSON chunks per language and namespace.

## Locked Decisions

- **Languages:** English (`en`, default and fallback) and Bahasa Indonesia (`id`). No browser language auto-detection.
- **Persistence:** `localStorage` key `nakama.lang` (guarded for restricted environments); `<html lang>` mirrors the active language.
- **Resource Layout:** `src/i18n/locales/{en,id}/<namespace>.json`.
- **Untranslated Terms:** Keep Indonesian statutory/domain terms literal (`PPh 21 TER`, `BPJS Kesehatan`, `BPJS Ketenagakerjaan`, `PTKP`, `NIK`, `NPWP`, `WIB`, `KPI`), brand `Nakama`, user data, and demo account names.
- **Authoritative Conventions & Glossary:** See `prepare/i18n/00_INDEX.md` (key naming, Indonesian glossary, tone).

## Adding Keys to an Existing Namespace

1. Add the key to **both** `src/i18n/locales/en/<ns>.json` and `src/i18n/locales/id/<ns>.json` using lower camelCase dot-nested keys (e.g. `actions.save`).
2. Keep interpolation placeholders identical across `en` and `id` (e.g. `{{count}}`, `{{total}}`).
3. For pluralized strings, provide matching `_one` and `_other` suffixes in both `en` and `id`.
4. Run `npm run i18n:check` and `npm run typecheck`.

## Adding a New Namespace

1. Create `src/i18n/locales/en/<ns>.json` and `src/i18n/locales/id/<ns>.json`.
2. Add `<ns>` to `ACTIVE_I18N_NAMESPACES` (and `PLANNED_I18N_NAMESPACES` if not already listed) in `src/i18n/namespaces.ts`.
3. Import the English JSON type and register `<ns>` inside `CustomTypeOptions.resources` in `src/i18n/types.d.ts` so `t('<ns>:...')` is typechecked.
4. Load it inside components with `useTranslation('<ns>')`. Vite's `import.meta.glob` in `src/i18n/index.ts` automatically splits each locale JSON into a lazy chunk.
5. Verify with:
   - `npm run i18n:check`
   - `npm run typecheck`
   - `npm run build`
