-- persist latest generated offering letter terms on the applicant for convert prefill
ALTER TABLE applicants
    ADD COLUMN IF NOT EXISTS offered_position_title TEXT,
    ADD COLUMN IF NOT EXISTS offered_basic_salary NUMERIC(15, 2),
    ADD COLUMN IF NOT EXISTS offered_fixed_allowance NUMERIC(15, 2),
    ADD COLUMN IF NOT EXISTS offered_start_date DATE,
    ADD COLUMN IF NOT EXISTS offering_confirmation_deadline DATE,
    ADD COLUMN IF NOT EXISTS offering_notes TEXT,
    ADD COLUMN IF NOT EXISTS offered_at TIMESTAMPTZ;
