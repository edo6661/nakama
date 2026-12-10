# Nakama HRIS Frontend i18n Guide

Internationalization uses `i18next`, `react-i18next`, and `i18next-resources-to-backend` with lazy code-split JSON chunks per language and namespace.

## Locked Decisions

- **Languages:** English (`en`, default and fallback) and Bahasa Indonesia (`id`). No browser language auto-detection.
- **Persistence:** `localStorage` key `nakama.lang` (guarded for restricted environments); `<html lang>` mirrors the active language.
- **Resource Layout:** `src/i18n/locales/{en,id}/<namespace>.json`.
- **Untranslated Terms:** Keep Indonesian statutory/domain terms literal (`PPh 21 TER`, `BPJS Kesehatan`, `BPJS Ketenagakerjaan`, `PTKP`, `NIK`, `NPWP`, `WIB`, `KPI`), brand `Nakama`, user data, and demo account names.
- **Locale & Timezone Variants:** English formatting uses `en-GB` (`DD MMM YYYY` and 24-hour time) and Indonesian uses `id-ID`. **All dates and times stay pinned to `Asia/Jakarta` (WIB)** — never switch to the browser's local timezone.
- **IDR Formatting:** Currency amounts stay `12.000.000` (dot grouping, no `Rp`) via `formatIDR` / `formatCompactIDR` in `src/lib/money.ts` across both languages.
- **Key naming & tone:** lower camelCase nested keys (e.g. `actions.save`); professional product UI copy in both `en` and `id`; keep statutory/domain terms literal as listed above.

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

## Adding a Language (out of scope today, documented for later)

1. Add the code to `SUPPORTED_LANGUAGES` and `isSupportedLanguage` in `src/i18n/index.ts`, and a locale mapping in `src/lib/format.ts` (`getIntlLocale`; timezone stays `Asia/Jakarta`).
2. Copy `locales/en/` to `locales/<code>/` and translate every file; add `common:language.<code>` / `<code>Short` labels and the option in `LanguageSwitcher`.
3. Extend `scripts/check-i18n.mjs` (it compares one target locale against `en`) so the new locale is checked too.
4. Keep the regulatory/brand terms literal and IDR as `12.000.000`.

## Guard Rail (`npm run i18n:lint`)

- `scripts/i18n-literals.mjs` parses every `src/**/*.{ts,tsx}` (oxc parser bundled with Vite, no extra dependency) and fails on hardcoded user-visible text: JSX text, `{'…'}`/ternary strings in JSX, UI props (`aria-label`, `title`, `placeholder`, `alt`, `label`, `description`, …), UI object props in constants (`label:`, `title:`, `message:` …), `notify`/`toast` literals, `confirm`/`alert`/`prompt`, `t(key, 'default')`, Zod messages (`.min(1, '…')`), recharts series `name`, and `document.title`.
- Allowed without a key: regulatory terms and brand (`PPh 21 TER`, `BPJS …`, `PTKP`, `NIK`, `NPWP`, `WIB`, `KPI`, `PP 58/2023`, `Nakama`, `Asia/Jakarta`), PTKP codes (`TK/0`), units (`m`, `KB`), emails/URLs, symbols, and key-like strings (`nav.dashboard`, `errors:network`, `LEAVE_DATE_OVERLAP`). Extend `WHITELIST_TERMS` only for regulatory/brand terms.
- `new Error('…')` messages are warnings (`npm run i18n:lint -- --warnings`); they must never reach the UI (`getApiErrorMessage` shows plain `Error.message`, so throw typed errors with a code and translate at render, like `FaceApiError`).
- Escape hatch for genuine non-UI strings: `// i18n-ignore` on the line, `// i18n-ignore-next-line` (or `{/* i18n-ignore-next-line */}` in JSX) above it, or `i18n-ignore-file`. Prefer a key; the ignore must be rare.
- Do not "fix" a finding by moving the literal into a constants file — the rule also checks constant `label`/`title`/`message` props, and it is still untranslated text.

## Unused Keys (`npm run i18n:check`)

- After parity checks, `i18n:check` lists `en` keys that no string or template literal in `src` can produce (warning, exit code unchanged). Keys referenced only through a template (`` t(`status.${value}`) ``) or a typed key map (`'roles.ADMIN'`) count as used.
- Delete a reported key from **both** locales. If it is really used through a computed string the scanner cannot see, reference it as a literal in a typed key map instead.

## API Errors (`errors` Namespace + `getApiErrorMessage`)

- `src/i18n/locales/{en,id}/errors.json` defines `code.<ERROR_CODE>` for every backend error code plus fallback keys (`generic`, `network`, `timeout`, `unauthorized`, `forbidden`, `notFound`, `validation`, `rateLimited`, `serverError`).
- Use `getApiErrorMessage(err, t)` (from `@/i18n/errors` or re-exported from `@/lib/api`):
  - Resolves `error.code` → `errors:code.<ERROR_CODE>`.
  - Passes through `VALIDATION_ERROR` field details (`error.fields`) when present.
  - Blocks raw technical strings (SQL, stack traces, Axios internals) and all 5xx backend messages, falling back to `errors:serverError` or `errors:generic`.
- Dialogs use native `<dialog>` (top layer) so toasts are hidden behind them — pass the translated string from `getApiErrorMessage(err, t)` to `<InlineAlert>` or `setError('root', { message })`.

## Toasts (`notify`)

- Use `notify.success`, `notify.error`, `notify.info`, `notify.warning` from `@/lib/notify` instead of calling `sonner`'s `toast` directly with hardcoded strings.
- Both title and `description` accept an i18n key (`'errors:network'`), a backend error code (`'LEAVE_DATE_OVERLAP'`), or a translated string, plus interpolation values (`{ count: 3 }`) and `{ error }` to attach `getApiErrorMessage(error)` as the toast description.
- Never pass JSX into Sonner `title` or `description`.

## Zod 4 Validation (`validation` Namespace)

- `configureZodI18n()` (called in `src/main.tsx`) sets Zod 4's global `z.config({ customError })` so default Zod issues translate dynamically at validation time using `validation.json`.
- For custom or field-specific rules in module-level schemas, use `zodMessage(key, params)` from `@/i18n/zod` (for example `.min(1, zodMessage('emailRequired'))` or `zodMessage('fieldMinLength', { field: () => i18n.t('validation:fields.reason'), min: 5 })`) so messages are evaluated lazily when validated.
- In React Hook Form components, call `useRevalidateOnLanguageChange(errors, trigger)` from `@/i18n/zod` so visible client-side validation errors re-render in the newly selected language immediately on language switch (without touching pristine fields or clearing server errors).

## Face Biometric Messages (`face` Namespace + `src/lib/faceMessages.ts`)

- `faceApi.ts` throws `FaceApiError` with a typed `code` (English message is for logs only). Never put a translated string in component state: store a `FaceErrorState` (`toFaceErrorState(err, fallbackKey)`) and call `translateFaceError(t, state)` at render so overlay and error text follows a language switch live.
- Widget copy lives in `face.json` and is shared across face UI; employee-specific toasts live in `employees:toast.face.*`.

## Payroll (`payroll` Namespace)

- Status labels: `getPayrollStatusLabel(t, status)` from `features/payroll/components/payrollUtils.ts` (pass a `t` that resolves `status.*` keys, e.g. `t('payroll:' + key)` from another namespace). Unknown enums fall back to the raw value.
- Guide/next-step copy lives in `payroll.json`; `constants/payrollGuide.ts` holds only typed key lists. Formula-detail lines are interpolated keys with pre-formatted amounts (`formatIDR`), never concatenated fragments; statutory terms (`PPh 21 TER`, `BPJS`, `PTKP`, `NPWP`, `PP 58/2023`…) stay literal in both languages.
- Payroll PDFs stay English (note shown in the breakdown dialog).

## Recruitment & Public Careers (`recruitment` + `careers` Namespaces)

- Stage/status labels: `getApplicantStageLabel(t, stage)` and `getManpowerStatusLabel(t, status)` from `features/recruitment/components/recruitmentUtils.ts` (unknown enums fall back to the raw value). Schema messages use `recruitmentZodMessage('validation.*')`; the public apply form uses its own lazy `careersMessage` helper (`careers:validation.*`).
- Hook toasts go through `notify` with `recruitment:`/`careers:` keys. The public careers page (`/careers/:companyCode`) renders `LanguageSwitcher` in its header; company/job content is data and never translated. The offering letter PDF stays English.

## Master Data (`masterData` Namespace)

- Schema messages use `masterZodMessage('validation.*', params)` and role badges/toasts use `getTenantRoleLabel(t, role)` (both in `features/master-data/components/masterFormUtils.ts`; unknown roles fall back to the raw code). Forms call `useRevalidateOnLanguageChange(errors, trigger)`.
- Hook toasts go through `notify('masterData:toast.<entity>.<event>', { error, description, descriptionValues })`. `notify` checks keys with `i18n.exists()` without `count`, so **toast keys must not use plural suffixes**; use a named placeholder (e.g. `{{quota}}`) instead.
- Branch/department/position/shift/holiday/leave-type names are data and are never translated; the demo geofence preset names/addresses and the raw role codes in the inline role select stay literal.

## Locale-Aware Dates, Times & Numbers (`src/lib/format.ts`)

- Use `formatDate`, `formatTime`, `formatDateTime`, `formatMonthYear`, `formatMonthName`, `getMonthOptions`, `getWeekdayLabels` (Monday-first), `formatRelative`, and `formatNumber` from `@/lib/format`.
- All date/time helpers pin `timeZone: 'Asia/Jakarta'` and pick `en-GB` (`en`) or `id-ID` (`id`) from the active i18next language.
- English defaults to `en-GB`; screens that always rendered `Dec 6, 2026` (employees, master data, recruitment, payroll timestamps) pass `englishLocale: 'en-US'` plus `day: 'numeric'` to keep English output unchanged. Indonesian is always `id-ID`.
- Never cache month labels at module level; call `getMonthOptions()` / `getPayrollMonthOptions()` at render and subscribe the component with `useTranslation()`.
- Date-only strings (`YYYY-MM-DD`) are anchored at midnight WIB (`+07:00`) so western browser timezones never shift dates backward.
- Keep using `formatIDR` / `formatCompactIDR` from `@/lib/money` for Rupiah amounts.

## Known Limitations (by design)

- Backend notification titles/bodies are stored English and shown as-is; only the bell/panel chrome is translated.
- Payslip and offering-letter PDFs and Excel exports stay English.
- User data (names, notes, reasons, department/position names, seed data) is never translated.
- Server `VALIDATION_ERROR` field messages (`error.fields`) pass through in backend English; client Zod schemas mirror the server rules, so this is rare.
- Decimal scores (KPI score, face similarity) use `.` as the decimal separator in both languages.

## Verification

- `npm run i18n:check`
- `npm run i18n:lint`
- `npm run lint`
- `npm run typecheck`
- `npm run build`
- Manual: switch EN/ID on login, top bar, and public careers; spot-check dialogs, toasts, empty states, and validation messages.
