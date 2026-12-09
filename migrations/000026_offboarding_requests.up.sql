CREATE TABLE offboarding_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    resignation_date DATE NOT NULL,
    last_working_day DATE NOT NULL,
    reason TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    review_note TEXT,
    reviewed_by UUID REFERENCES employees(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    clearance_items JSONB NOT NULL DEFAULT '[]'::jsonb,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_offboarding_dates CHECK (last_working_day >= resignation_date),
    CONSTRAINT chk_offboarding_status CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'COMPLETED'))
);

CREATE INDEX idx_offboarding_requests_company ON offboarding_requests(company_id);
CREATE INDEX idx_offboarding_requests_employee ON offboarding_requests(company_id, employee_id);
CREATE INDEX idx_offboarding_requests_status ON offboarding_requests(company_id, status);
CREATE UNIQUE INDEX idx_offboarding_requests_active_employee ON offboarding_requests(company_id, employee_id) WHERE status IN ('PENDING', 'APPROVED');
