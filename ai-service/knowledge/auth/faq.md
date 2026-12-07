---
title: Nakama HRIS Frequently Asked Questions
audience: auth
updated: 2026-12-07
---

## Why can't I submit a leave request?

Submitting leave requires an assigned direct manager (`reports_to_id`). If your profile does not have a direct manager set, the API returns `422 REPORTS_TO_REQUIRED` and the Request Leave button is disabled with an explanatory banner. Ask HC to assign your Reports To manager on your employee profile. Also verify that your selected dates include at least one effective working day (not purely weekends/holidays) and do not overlap an existing leave request.

## Why can't Company Admin view Payroll or Salaries?

Nakama HRIS enforces strict separation of duties through `ForbidAdminOnPayroll`. Company Admins (`ADMIN`) manage organization master data, user roles, and audit logs, while compensation, salary/bank/tax profiles, payroll periods, and payslips are restricted to HC (and personal payslips for individual employees).

## Why was I marked ALPHA on a workday?

The daily auto-alpha cron runs at 23:59:00 WIB and marks an active employee `ALPHA` if they had no clock-in record, no `APPROVED` leave covering that date, no scheduled day off (`is_day_off = TRUE`), and no company holiday. If you forgot to clock in or out, submit an Attendance Correction request (clock-in only, clock-out only, or both) for review by your direct manager or HC.

## Why is the Add KPI Target button disabled?

On the Team KPI page, Add KPI Target is disabled when: (1) employee or KPI data is still loading, (2) no employee is selected, (3) you selected yourself (self-management is blocked for all roles including HC), (4) the employee's quarterly KPI weights already total 100%, or (5) the KPI list failed to load.

## What can the Nakama Assistant do for me?

When you are signed in, the assistant answers HR policy and how-to questions from the Nakama knowledge base, and it can look up **your own** data read-only: your profile and direct manager (who approves your leave), leave balance and recent leave requests, today's attendance and a monthly attendance summary, your latest payslip (gross, deductions, take-home pay), your current-quarter KPI score, and your pending items (plus requests waiting for your review if you are an approver). It uses your own login, so the same role rules apply as in the app: for example, Company Admins cannot see payroll through the assistant either.

## What can't the Nakama Assistant do?

The assistant never changes anything: it cannot apply for leave, approve or reject requests, clock in or out, or edit data; use the related Nakama pages for those actions. It is a personal assistant, so it does not answer questions about other employees' salary, leave, attendance, or KPIs (even for HC or managers); use the module pages your role allows. Signed-out visitors can only ask about the project, its features, the demo guide, and the author.

## Why did my attachment or payslip link stop working?

Uploaded attachments, selfies, offering letters, and payslip PDFs are stored in private S3-compatible object storage (Cloudflare R2 or MinIO) and served through **15-minute presigned URLs**. Simply reopen or refresh the file preview/download action to request a fresh presigned URL.
