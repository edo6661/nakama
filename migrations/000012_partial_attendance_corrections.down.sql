-- restore NOT NULL only when both proposed clocks are populated; otherwise seed/demo rows may fail.
DELETE FROM attendance_corrections
WHERE proposed_clock_in IS NULL OR proposed_clock_out IS NULL;

ALTER TABLE attendance_corrections
    ALTER COLUMN proposed_clock_in SET NOT NULL,
    ALTER COLUMN proposed_clock_out SET NOT NULL;

ALTER TABLE attendances
    DROP COLUMN IF EXISTS corrected_at;
