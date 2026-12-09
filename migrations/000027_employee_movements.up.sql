CREATE TABLE employee_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    movement_type VARCHAR(30) NOT NULL,
    effective_date DATE NOT NULL,
    from_label VARCHAR(200) NOT NULL,
    to_label VARCHAR(200) NOT NULL,
    notes TEXT,
    document_key TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_employee_movements_company ON employee_movements(company_id);
CREATE INDEX idx_employee_movements_employee ON employee_movements(company_id, employee_id, effective_date DESC);
