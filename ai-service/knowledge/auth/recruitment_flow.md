---
title: Recruitment Flow and Employee Onboarding
audience: auth
updated: 2026-12-07
---

## Manpower Requests and Approval Policy

Hiring starts with a Manpower Request created by a Direct Manager or HC specifying the target position, headcount, reason, and optional job title and description. Review permissions depend on the company's `manpower_approval_policy`:
- `DIRECT_MANAGER`: either HC or the requester's direct manager can approve or reject.
- `HC_DEPARTMENT`: only HC can approve or reject.

Requesters can never review their own manpower requests (`can_review` is enforced by the backend). Rejecting a manpower request requires a `review_note` (5–500 trimmed characters). Approved requests can be published (`is_published = true`) as open job listings.

## Public Job Listings and CV Auto-Fill

Published listings appear on the company's unauthenticated public careers page (`/careers/:companyCode`). Candidates upload their CV (PDF or DOCX) and can optionally click **Auto-fill from CV** to extract structured profile fields (such as headline, location, links, summary, skills, education, and experience) via the AI gateway. Auto-filled fields are always editable and reviewable before submission; the form never auto-submits, and the original CV file is uploaded unchanged.

## Candidate Pipeline and Offering Letters

HC manages applicants across the Kanban pipeline: `APPLIED` -> `SCREENING` -> `INTERVIEW` -> `OFFERING` -> `HIRED` or `REJECTED`. At the offering stage, HC can generate an Offering Letter PDF (saved to object storage) and persist offer terms on the applicant (position, offered basic salary, fixed allowance, start date, confirmation deadline, and notes).

## Convert to Employee and Board Visibility

Once a candidate reaches `HIRED`, HC clicks **Convert to Employee** to create an active employee profile and login user account in a single atomic transaction. The conversion form prefills `basic_salary`, `fixed_allowance`, and `join_date` from the saved offer terms (requiring `basic_salary > 0`), and onboarding directs the new employee to master face enrollment. To keep the Kanban board focused, onboarded candidates are automatically hidden from the default pipeline view 7 days after conversion (`converted_at`), while remaining accessible via the "Show all onboarded" toggle or pipeline search.
