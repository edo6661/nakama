CREATE TABLE company_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    asset_code VARCHAR(60) NOT NULL,
    name VARCHAR(160) NOT NULL,
    category VARCHAR(30) NOT NULL,
    serial_number VARCHAR(120),
    status VARCHAR(30) NOT NULL DEFAULT 'AVAILABLE',
    assigned_to_employee_id UUID REFERENCES employees(id) ON DELETE SET NULL,
    assigned_at TIMESTAMPTZ,
    returned_at TIMESTAMPTZ,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_company_assets_company_code UNIQUE (company_id, asset_code)
);

CREATE INDEX idx_company_assets_company ON company_assets(company_id);
CREATE INDEX idx_company_assets_assigned_employee ON company_assets(company_id, assigned_to_employee_id);
