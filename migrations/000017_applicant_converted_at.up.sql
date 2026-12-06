-- track when an applicant was converted to an employee for 7-day pipeline visibility
ALTER TABLE applicants
    ADD COLUMN IF NOT EXISTS converted_at TIMESTAMPTZ;

UPDATE applicants
SET converted_at = updated_at
WHERE converted_employee_id IS NOT NULL
  AND converted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_applicants_company_converted
    ON applicants(company_id, converted_at)
    WHERE converted_employee_id IS NOT NULL;
