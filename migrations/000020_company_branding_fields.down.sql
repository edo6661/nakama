ALTER TABLE companies
    DROP COLUMN IF EXISTS brand_color,
    DROP COLUMN IF EXISTS signatory_title,
    DROP COLUMN IF EXISTS signatory_name,
    DROP COLUMN IF EXISTS tax_id,
    DROP COLUMN IF EXISTS address;
