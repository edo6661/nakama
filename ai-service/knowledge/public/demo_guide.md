---
title: Demo Guide and Roles to Try
audience: public
updated: 2026-12-07
---

## Quick-Login Demo Switcher

The login page includes a 1-click Quick-Login switcher backed by seeded demo data across two isolated companies: **PT Nakama Teknologi Indonesia** (company code `NAKAMA`) and **PT Nusantara Kreatif** (company code `NUSANTARA`). No manual credential typing is required to switch between personas during evaluation.

## Demo Personas in NAKAMA

- **Super Admin:** Manages global tenant companies and platform-level configuration (`company_id` is null). Does not access individual employee operational records.
- **Company Admin:** Manages organization master data (branches, departments, positions, shifts, holidays, leave types), user roles, and audit logs. Strictly blocked from viewing salary or payroll data.
- **Human Capital (HC):** Manages the employee directory, compensation/bank/tax profiles, attendance monitoring, leave approvals, payroll period calculation and finalization, and the recruitment Kanban pipeline.
- **Direct Manager:** Manages direct reports, approves or rejects team leave and attendance corrections, submits manpower requests, and assigns/scores quarterly KPIs for subordinates.
- **Employee:** Demonstrates live webcam face enrollment (seeded un-enrolled so you can test enrollment immediately), geofenced clock-in/out (with a demo geofence bypass option), monthly calendar view, leave requests, KPI self-realization, and personal payslips.

## What to Try Next

1. Visit the public careers page (`/careers/NAKAMA`) from the login footer to submit an application and test optional CV auto-fill.
2. Switch to Employee to enroll a master face photo and clock in, then inspect the monthly attendance calendar or submit a partial attendance correction.
3. Switch to Direct Manager or HC to review pending leave/corrections with approval or a mandatory rejection reason, score team KPIs, and walk a payroll period through `CALCULATED` to `FINALIZED` with a downloadable PDF payslip.
4. Switch to Company Admin to verify audit logs and confirm that payroll routes remain blocked (`403 Forbidden`).
5. Switch to a `NUSANTARA` account to verify strict multi-tenant data isolation between companies.
