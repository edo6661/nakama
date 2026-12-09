CREATE TABLE disciplinary_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    level VARCHAR(20) NOT NULL CHECK (level IN ('VERBAL', 'SP1', 'SP2', 'SP3')),
    issued_date DATE NOT NULL,
    valid_until DATE,
    reason TEXT NOT NULL,
    document_key TEXT,
    issued_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_disciplinary_records_company ON disciplinary_records(company_id);
CREATE INDEX idx_disciplinary_records_employee ON disciplinary_records(company_id, employee_id, issued_date DESC);
