-- reviewer reason shown to the requester; required by the app on reject only
ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS review_note TEXT;
ALTER TABLE attendance_corrections ADD COLUMN IF NOT EXISTS review_note TEXT;
ALTER TABLE manpower_requests ADD COLUMN IF NOT EXISTS review_note TEXT;
