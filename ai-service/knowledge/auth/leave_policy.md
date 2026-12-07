---
title: Leave Policy, Ledger, and Approvals
audience: auth
updated: 2026-12-07
---

## Leave Ledger and Effective Working Days

Annual leave quotas are tracked per employee, leave type, and `period_year` in `leave_balances` (`balance` and `used`). When submitting a leave request, Nakama HRIS calculates `total_days` as **effective working days** between `start_date` and `end_date`: weekends (based on the company's `work_days_per_week` setting) and registered company `holidays` are automatically excluded.

## Overlap, Attachments, and Reports-To Requirement

Leave submissions enforce three upfront checks:
- **Reports-To Required:** Every requester (including HC) must have an assigned direct manager (`reports_to_id`). If `reports_to_id` is empty, the API rejects the request with `422 REPORTS_TO_REQUIRED` without saving data, and the UI shows a banner disabling submission until HC assigns a manager. Employees cannot report to themselves, and manager hierarchies cannot form cycles.
- **Date Overlap:** Submitting dates that overlap an existing active/pending/approved leave request fails with `LEAVE_DATE_OVERLAP`.
- **Supporting Attachments:** Requests may include a supporting attachment (such as a medical letter for sick leave), uploaded to object storage and viewable via short-lived 15-minute presigned URLs.

## Approval Workflow and Reject Reasons

When a leave request is submitted, it enters `PENDING` status and notifies the requester's direct manager only. Direct managers can review requests from their direct reports; HC can review any employee's leave request except their own.

- **Approve:** Deducts the effective working days from the employee's leave balance ledger and sends an in-app notification. No note is required on approval.
- **Reject:** Requires a mandatory `review_note` between 5 and 500 trimmed characters. The reason is saved on the request, recorded in the audit log, included in the requester's notification, and shown inline in the request's status cell.
- **Cancel:** Employees can cancel their own `PENDING` leave requests without providing a rejection note.
