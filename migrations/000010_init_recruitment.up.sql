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
    converted_employee_id UUID REFERENCES employees(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_applicants_company_stage ON applicants(company_id, stage);
CREATE INDEX idx_applicants_manpower ON applicants(company_id, manpower_request_id);
