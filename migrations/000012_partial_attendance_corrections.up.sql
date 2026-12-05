-- partial corrections: allow clock-in-only / clock-out-only proposals without wiping the other side.
-- handoff for Fix 06 "Corrected" badge: attendances.corrected_at is set on approve (null = never corrected).

ALTER TABLE attendance_corrections
    ALTER COLUMN proposed_clock_in DROP NOT NULL,
    ALTER COLUMN proposed_clock_out DROP NOT NULL;

ALTER TABLE attendances
    ADD COLUMN corrected_at TIMESTAMPTZ NULL;
