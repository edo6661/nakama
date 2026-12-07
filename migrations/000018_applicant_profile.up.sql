-- store optional candidate profile details extracted from CV or entered manually on public careers apply
ALTER TABLE applicants
    ADD COLUMN IF NOT EXISTS headline TEXT,
    ADD COLUMN IF NOT EXISTS location TEXT,
    ADD COLUMN IF NOT EXISTS linkedin_url TEXT,
    ADD COLUMN IF NOT EXISTS github_url TEXT,
    ADD COLUMN IF NOT EXISTS portfolio_url TEXT,
    ADD COLUMN IF NOT EXISTS years_experience NUMERIC(4, 1),
    ADD COLUMN IF NOT EXISTS skills TEXT[],
    ADD COLUMN IF NOT EXISTS summary TEXT,
    ADD COLUMN IF NOT EXISTS education JSONB,
    ADD COLUMN IF NOT EXISTS experience JSONB,
    ADD COLUMN IF NOT EXISTS profile_source VARCHAR(10);

ALTER TABLE applicants
    DROP CONSTRAINT IF EXISTS chk_applicants_profile_source;

ALTER TABLE applicants
    ADD CONSTRAINT chk_applicants_profile_source
    CHECK (profile_source IS NULL OR profile_source IN ('MANUAL', 'CV_AI'));
