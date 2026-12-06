DROP INDEX IF EXISTS idx_applicants_company_converted;

ALTER TABLE applicants
    DROP COLUMN IF EXISTS converted_at;
