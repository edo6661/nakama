CREATE TABLE pph21_ter_rates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category VARCHAR(5) NOT NULL,
    gross_min NUMERIC(15, 2) NOT NULL,
    gross_max NUMERIC(15, 2) NOT NULL,
    -- numeric(6,4) stores decimal fractions from 0.0000 (0%) up to 0.3400 (34%)
    rate_percentage NUMERIC(6, 4) NOT NULL,
    CONSTRAINT uq_pph21_ter_category_range UNIQUE (category, gross_min, gross_max)
);

CREATE INDEX idx_pph21_ter_rates_lookup ON pph21_ter_rates(category, gross_min, gross_max);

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
    CONSTRAINT uq_period_employee UNIQUE (payroll_period_id, employee_id)
);

CREATE INDEX idx_payslips_company_period ON payslips(company_id, payroll_period_id);
