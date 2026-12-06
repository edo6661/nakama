ALTER TABLE applicants
    DROP COLUMN IF EXISTS offered_at,
    DROP COLUMN IF EXISTS offering_notes,
    DROP COLUMN IF EXISTS offering_confirmation_deadline,
    DROP COLUMN IF EXISTS offered_start_date,
    DROP COLUMN IF EXISTS offered_fixed_allowance,
    DROP COLUMN IF EXISTS offered_basic_salary,
    DROP COLUMN IF EXISTS offered_position_title;
