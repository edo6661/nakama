ALTER TABLE applicants
    DROP CONSTRAINT IF EXISTS chk_applicants_profile_source;

ALTER TABLE applicants
    DROP COLUMN IF EXISTS profile_source,
    DROP COLUMN IF EXISTS experience,
    DROP COLUMN IF EXISTS education,
    DROP COLUMN IF EXISTS summary,
    DROP COLUMN IF EXISTS skills,
    DROP COLUMN IF EXISTS years_experience,
    DROP COLUMN IF EXISTS portfolio_url,
    DROP COLUMN IF EXISTS github_url,
    DROP COLUMN IF EXISTS linkedin_url,
    DROP COLUMN IF EXISTS location,
    DROP COLUMN IF EXISTS headline;
