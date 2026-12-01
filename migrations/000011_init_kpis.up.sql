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
