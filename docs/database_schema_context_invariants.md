# Database Schema Context & Invariants — Nakama HRIS

> **PENTING UNTUK AGENT (Cursor / Antigravity / CLI):**  
> Dokumen ini adalah **konteks dasar & living reference**. Skema ini **TIDAK BERSIFAT KAKU (MUTLAK)**.  
> Jika saat implementasi modul tertentu kamu menemukan kolom, enum, tipe data, atau relasi yang kurang atau butuh disesuaikan, **kamu diizinkan untuk menambah atau menyesuaikannya** melalui file migrasi resmi (`migrations/`), asalkan tetap mematuhi prinsip _Invariants_ di bawah.

---

## 1. Aturan Wajib (Schema Invariants)

1. **UUID Primary Keys:** Semua tabel menggunakan `UUID PRIMARY KEY DEFAULT gen_random_uuid()`.
2. **Multi-Tenancy Isolation:** Semua tabel bisnis (transaksi & master per-kantor) **WAJIB** memiliki kolom:
   ```sql
   company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE
   ```
   _Pengecualian:_ Tabel global seperti `users` murni dan `pph21_ter_rates` (tarif pajak nasional).
3. **Hard Deletes:** Sesuai kesepakatan PRD untuk portofolio, gunakan foreign key `ON DELETE CASCADE`. Jangan gunakan mekanisme _soft delete_ (`deleted_at`) yang rumit.
   - **Hapus tenant:** `users` tidak punya FK ke `companies`, jadi cascade saja meninggalkan login yatim. `DeleteCompany` (satu transaksi) juga menghapus user non-super-admin yang **tidak punya `user_companies` tersisa**, supaya email bisa dipakai ulang. User dengan membership di tenant lain dan super admin tidak pernah dihapus (fix `12`, migrasi `000013` membersihkan sisa lama).
4. **Timezone:** Gunakan `TIMESTAMPTZ` untuk seluruh stempel waktu. Selalu asumsikan zona waktu bisnis adalah **WIB (Asia/Jakarta)**.
5. **Format Biometrik Wajah:**
   - Foto selfie & master disimpan di **Cloudflare R2** (hanya URL-nya yang disimpan di database).
   - Nilai komparasi biometrik disimpan sebagai vektor `JSONB` atau array float (misal `float8[]` 192 / 512 dimensi) di tabel `employees.face_embedding`.

---

## 2. Peta Entitas & Relasi (Mental Model untuk Agent)

```text
[companies] ──< [company_settings]
     │
     ├──< [user_companies] >── [users]
     │
     ├──< [branches]
     ├──< [departments] ──< [positions]
     ├──< [shifts]
     ├──< [holidays]
     │
     ├──< [employees] ──< [employee_bank_tax]
     │         │      ──< [employee_salaries]
     │         ├── self-reference (reports_to_id -> employees.id)
     │         │
     │         ├──< [attendances] ──< [attendance_corrections]
     │         ├──< [leave_balances]
     │         ├──< [leave_requests]
     │         ├──< [kpis]
     │         ├──< [payslips] >── [payroll_periods]   -- + verification_code (QR)
     │         ├──< [employee_documents]               -- vault R2 (000021)
     │         ├──< [employee_contracts]               -- 000025
     │         ├──< [employee_movements]               -- career history 000027
     │         └──< [disciplinary_records]             -- 000029
     │
     ├──< [announcements]                              -- 000022
     ├──< [company_assets]                             -- 000028
     ├──< [offboarding_requests]                       -- 000026
     ├──< [manpower_requests] ──< [applicants]         -- applicants.verification_code (QR)
     ├──< [audit_logs]
     ├──< [employee_schedules]
     └──< [cron_logs]
```

> **Phase 13 DDL:** detail kolom & constraint ada di `migrations/000021`–`000029` (dan branding `000020`, onboarding tasks `000024`). Living reference di atas cukup untuk peta entitas; OpenAPI mencerminkan kontrak HTTP.

---

## 3. Kamus Kolom & Referensi DDL (Baseline)

### A. Core & Auth

```sql
CREATE TABLE companies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL,
    code VARCHAR(50) UNIQUE NOT NULL,
    logo_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE company_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID UNIQUE NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    work_days_per_week INT NOT NULL DEFAULT 5,
    face_similarity_threshold NUMERIC(3, 2) NOT NULL DEFAULT 0.80,
    payroll_cutoff_day INT NOT NULL DEFAULT 25,
    manpower_approval_policy VARCHAR(30) NOT NULL DEFAULT 'DIRECT_MANAGER',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(150) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    is_super_admin BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE user_companies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    role VARCHAR(30) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_user_company_role UNIQUE (user_id, company_id, role)
);
CREATE INDEX idx_user_companies_lookup ON user_companies(user_id, company_id);
```

### B. Master Organisasi

```sql
CREATE TABLE departments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_departments_company_name UNIQUE (company_id, name)
);
CREATE INDEX idx_departments_company ON departments(company_id);

CREATE TABLE positions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    department_id UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_positions_company_dept_name UNIQUE (company_id, department_id, name)
);
CREATE INDEX idx_positions_company ON positions(company_id);
CREATE INDEX idx_positions_department ON positions(department_id);

CREATE TABLE branches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    address TEXT,
    latitude NUMERIC(10, 8) NOT NULL,
    longitude NUMERIC(11, 8) NOT NULL,
    radius_meters INT NOT NULL DEFAULT 50,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_branches_company_name UNIQUE (company_id, name)
);
CREATE INDEX idx_branches_company ON branches(company_id);

CREATE TABLE shifts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    name VARCHAR(50) NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    late_tolerance_minutes INT NOT NULL DEFAULT 15,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_shifts_company_name UNIQUE (company_id, name)
);
CREATE INDEX idx_shifts_company ON shifts(company_id);

CREATE TABLE holidays (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    holiday_date DATE NOT NULL,
    name VARCHAR(150) NOT NULL,
    is_national BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_holidays_company_date_name UNIQUE (company_id, holiday_date, name)
);
CREATE INDEX idx_holidays_company ON holidays(company_id);
CREATE INDEX idx_holidays_company_date ON holidays(company_id, holiday_date);
```

### C. Data Karyawan & Biometrik

```sql
CREATE TABLE employees (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    nik VARCHAR(50) NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    phone VARCHAR(30),
    gender VARCHAR(10),
    join_date DATE NOT NULL,
    employment_status VARCHAR(30) NOT NULL DEFAULT 'PERMANENT',
    reports_to_id UUID REFERENCES employees(id) ON DELETE SET NULL,
    branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
    department_id UUID NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
    position_id UUID NOT NULL REFERENCES positions(id) ON DELETE RESTRICT,
    shift_id UUID NOT NULL REFERENCES shifts(id) ON DELETE RESTRICT,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    face_embedding JSONB,
    face_photo_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_company_nik UNIQUE (company_id, nik)
);
CREATE INDEX idx_employees_company ON employees(company_id);
CREATE INDEX idx_employees_reports_to ON employees(reports_to_id);

CREATE TABLE employee_bank_tax (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    employee_id UUID UNIQUE NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    bank_name VARCHAR(50),
    bank_account_number VARCHAR(50),
    npwp VARCHAR(50),
    ptkp_status VARCHAR(10) NOT NULL DEFAULT 'TK/0',
    bpjs_kes_number VARCHAR(50),
    bpjs_tk_number VARCHAR(50),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_employee_bank_tax_company ON employee_bank_tax(company_id);
```

### D. Operasional Absensi & Cuti

```sql
CREATE TABLE attendances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    attendance_date DATE NOT NULL,
    clock_in TIMESTAMPTZ,
    clock_out TIMESTAMPTZ,
    clock_in_latitude NUMERIC(10, 8),
    clock_in_longitude NUMERIC(11, 8),
    clock_in_photo_url TEXT,
    clock_out_latitude NUMERIC(10, 8),
    clock_out_longitude NUMERIC(11, 8),
    clock_out_photo_url TEXT,
    similarity_score NUMERIC(5, 4),
    status VARCHAR(20) NOT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_employee_date UNIQUE (employee_id, attendance_date)
);
CREATE INDEX idx_attendances_company_date ON attendances(company_id, attendance_date);

CREATE TABLE attendance_corrections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    attendance_id UUID NOT NULL REFERENCES attendances(id) ON DELETE CASCADE,
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    proposed_clock_in TIMESTAMPTZ NOT NULL,
    proposed_clock_out TIMESTAMPTZ NOT NULL,
    reason TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    approved_by UUID REFERENCES employees(id) ON DELETE SET NULL,
    action_at TIMESTAMPTZ,
    review_note TEXT, -- reviewer reason; required by app on reject (fix 16)
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_attendance_corrections_company ON attendance_corrections(company_id);

CREATE TABLE leave_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    name VARCHAR(50) NOT NULL,
    default_quota INT NOT NULL DEFAULT 12,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_leave_types_company_name UNIQUE (company_id, name)
);
CREATE INDEX idx_leave_types_company ON leave_types(company_id);

CREATE TABLE leave_balances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- tenant isolation for leave ledger queries (scope 15)
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    leave_type_id UUID NOT NULL REFERENCES leave_types(id) ON DELETE CASCADE,
    period_year INT NOT NULL,
    balance INT NOT NULL DEFAULT 12,
    used INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_employee_leave_year UNIQUE (employee_id, leave_type_id, period_year)
);
CREATE INDEX idx_leave_balances_company_emp ON leave_balances(company_id, employee_id);

CREATE TABLE leave_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    leave_type_id UUID NOT NULL REFERENCES leave_types(id) ON DELETE CASCADE,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    total_days INT NOT NULL,
    reason TEXT NOT NULL,
    attachment_url TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    approved_by UUID REFERENCES employees(id) ON DELETE SET NULL,
    action_at TIMESTAMPTZ,
    review_note TEXT, -- reviewer reason; required by app on reject (fix 16)
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_leave_requests_company_emp ON leave_requests(company_id, employee_id);
CREATE INDEX idx_leave_requests_company_status ON leave_requests(company_id, status);
```


### E. Payroll, BPJS & PPh 21 TER

```sql
CREATE TABLE pph21_ter_rates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category VARCHAR(5) NOT NULL,
    gross_min NUMERIC(15, 2) NOT NULL,
    gross_max NUMERIC(15, 2) NOT NULL,
    -- numeric(6,4) stores decimal fractions from 0.0000 (0%) up to 0.3400 (34%) (scope 18)
    rate_percentage NUMERIC(6, 4) NOT NULL,
    CONSTRAINT uq_pph21_ter_category_range UNIQUE (category, gross_min, gross_max)
);
CREATE INDEX idx_pph21_ter_rates_lookup ON pph21_ter_rates(category, gross_min, gross_max);

CREATE TABLE employee_salaries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    employee_id UUID UNIQUE NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    basic_salary NUMERIC(15, 2) NOT NULL DEFAULT 0,
    fixed_allowance NUMERIC(15, 2) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_employee_salaries_company ON employee_salaries(company_id);

CREATE TABLE payroll_periods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    period_month INT NOT NULL,
    period_year INT NOT NULL,
    total_gross NUMERIC(18, 2) NOT NULL DEFAULT 0,
    total_net NUMERIC(18, 2) NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    finalized_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_company_payroll_period UNIQUE (company_id, period_month, period_year)
);
CREATE INDEX idx_payroll_periods_company ON payroll_periods(company_id, period_year DESC, period_month DESC);

CREATE TABLE payslips (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- tenant isolation and period attendance audit metadata (scope 18)
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    payroll_period_id UUID NOT NULL REFERENCES payroll_periods(id) ON DELETE CASCADE,
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    basic_salary NUMERIC(15, 2) NOT NULL,
    allowance NUMERIC(15, 2) NOT NULL DEFAULT 0,
    working_days INT NOT NULL DEFAULT 22,
    alpha_count INT NOT NULL DEFAULT 0,
    alpha_cut NUMERIC(15, 2) NOT NULL DEFAULT 0,
    bpjs_kes_cut NUMERIC(15, 2) NOT NULL DEFAULT 0,
    bpjs_tk_cut NUMERIC(15, 2) NOT NULL DEFAULT 0,
    pph21_ter_cut NUMERIC(15, 2) NOT NULL DEFAULT 0,
    take_home_pay NUMERIC(15, 2) NOT NULL,
    payslip_pdf_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- formula snapshot frozen at calculation (migration 000014, fix 15); NULL only for slips calculated before it.
    -- the payslip "Formula details" UI never recomputes tax from today's ptkp/ter table when these are NULL
    taxable_gross NUMERIC(15, 2),  -- gross − alpha + employer bpjs kes 4% (capped) + jkk 0.24% + jkm 0.30%
    ter_category VARCHAR(1),       -- pp 58/2023 A/B/C from ptkp_status
    ter_rate NUMERIC(6, 4),        -- fraction, same unit as pph21_ter_rates.rate_percentage
    ptkp_status VARCHAR(10),       -- snapshot; detail api prefers it over employee_bank_tax.ptkp_status
    bpjs_kes_basis NUMERIC(15, 2), -- min(basic + allowance, kesehatan cap)
    bpjs_jp_basis NUMERIC(15, 2),  -- min(basic + allowance, jp cap)
    CONSTRAINT uq_period_employee UNIQUE (payroll_period_id, employee_id)
);
CREATE INDEX idx_payslips_company_period ON payslips(company_id, payroll_period_id);
```

### F. Rekrutmen, KPI & Audit Log

```sql
CREATE TABLE manpower_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    requested_by UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    position_id UUID NOT NULL REFERENCES positions(id) ON DELETE RESTRICT,
    headcount INT NOT NULL DEFAULT 1,
    reason TEXT NOT NULL,
    job_title VARCHAR(150),
    job_description TEXT,
    is_published BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    approved_by UUID REFERENCES employees(id) ON DELETE SET NULL,
    action_at TIMESTAMPTZ,
    review_note TEXT, -- reviewer reason; required by app on reject (fix 16)
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_manpower_company_status ON manpower_requests(company_id, status);

CREATE TABLE applicants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    manpower_request_id UUID REFERENCES manpower_requests(id) ON DELETE SET NULL,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(150) NOT NULL,
    phone VARCHAR(30) NOT NULL,
    resume_url TEXT NOT NULL,
    stage VARCHAR(30) NOT NULL DEFAULT 'APPLIED',
    notes TEXT,
    offering_letter_url TEXT,
    offered_position_title TEXT,
    offered_basic_salary NUMERIC(15, 2),
    offered_fixed_allowance NUMERIC(15, 2),
    offered_start_date DATE,
    offering_confirmation_deadline DATE,
    offering_notes TEXT,
    offered_at TIMESTAMPTZ,
    converted_employee_id UUID REFERENCES employees(id) ON DELETE SET NULL,
    converted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_applicants_company_stage ON applicants(company_id, stage);
CREATE INDEX idx_applicants_manpower ON applicants(company_id, manpower_request_id);
CREATE INDEX idx_applicants_company_converted ON applicants(company_id, converted_at) WHERE converted_employee_id IS NOT NULL;

CREATE TABLE kpis (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    quarter INT NOT NULL CHECK (quarter BETWEEN 1 AND 4),
    year INT NOT NULL,
    title VARCHAR(200) NOT NULL,
    weight_percentage INT NOT NULL CHECK (weight_percentage BETWEEN 1 AND 100),
    target_metric TEXT NOT NULL,
    actual_metric TEXT,
    score NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (score BETWEEN 0 AND 100),
    feedback TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_kpis_company_emp_period ON kpis(company_id, employee_id, year, quarter);

CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID REFERENCES companies(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(50) NOT NULL,
    entity VARCHAR(50) NOT NULL,
    entity_id UUID NOT NULL,
    payload JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_audit_logs_company ON audit_logs(company_id);
```

### G. System Operational & Session (Pelengkap)

CREATE TABLE refresh_tokens (
id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
token_hash TEXT NOT NULL,
expires_at TIMESTAMPTZ NOT NULL,
revoked BOOLEAN NOT NULL DEFAULT FALSE,
created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_refresh_tokens_user ON refresh_tokens(user_id);

CREATE TABLE employee_schedules (
id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
shift_id UUID NOT NULL REFERENCES shifts(id) ON DELETE CASCADE,
schedule_date DATE NOT NULL,
is_day_off BOOLEAN NOT NULL DEFAULT FALSE,
created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
CONSTRAINT uq_employee_schedule_date UNIQUE (employee_id, schedule_date)
);
CREATE INDEX idx_employee_schedules_date ON employee_schedules(schedule_date);

CREATE TABLE cron_logs (
id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
-- tenant isolation for per-company scheduler execution logs (scope 13)
company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
job_name VARCHAR(100) NOT NULL,
status VARCHAR(20) NOT NULL, -- SUCCESS, FAILED
records_processed INT NOT NULL DEFAULT 0,
error_message TEXT,
executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_cron_logs_company_executed ON cron_logs(company_id, executed_at DESC);
