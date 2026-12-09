ALTER TABLE applicants
    DROP COLUMN IF EXISTS verification_code;

ALTER TABLE payslips
    DROP COLUMN IF EXISTS verification_code;
