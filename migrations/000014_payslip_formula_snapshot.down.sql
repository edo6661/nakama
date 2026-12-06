ALTER TABLE payslips
    DROP COLUMN IF EXISTS bpjs_jp_basis,
    DROP COLUMN IF EXISTS bpjs_kes_basis,
    DROP COLUMN IF EXISTS ptkp_status,
    DROP COLUMN IF EXISTS ter_rate,
    DROP COLUMN IF EXISTS ter_category,
    DROP COLUMN IF EXISTS taxable_gross;
