-- frozen intermediate tax/bpjs values so finalized slips stay explainable after ptkp or ter table changes;
-- nullable because slips calculated before this migration have no snapshot
ALTER TABLE payslips
    ADD COLUMN taxable_gross NUMERIC(15, 2),
    ADD COLUMN ter_category VARCHAR(1),
    -- fraction like pph21_ter_rates.rate_percentage (0.0700 = 7%)
    ADD COLUMN ter_rate NUMERIC(6, 4),
    ADD COLUMN ptkp_status VARCHAR(10),
    ADD COLUMN bpjs_kes_basis NUMERIC(15, 2),
    ADD COLUMN bpjs_jp_basis NUMERIC(15, 2);
