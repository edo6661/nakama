---
title: RBAC Roles and Separation of Duties
audience: auth
updated: 2026-12-07
---

## Role Hierarchy Overview

Nakama HRIS separates platform administration, company configuration, Human Capital operations, direct management, and employee self-service. Every business request runs inside an authenticated JWT context carrying `user_id`, `company_id`, `role`, and `is_super_admin`.

## Super Admin

Super Admins operate at the platform level with `company_id = NULL` on `/superadmin/*` routes. They register, activate, deactivate, or delete tenant companies and can inspect internal AI provider health status (`/api/v1/ai/admin/status`). Super Admins do not access individual employee records, attendance, leave, or payroll data inside tenants. Deleting a company permanently cascades its tenant records and also deletes user accounts left with zero remaining company memberships (Super Admin accounts are never deleted).

## Company Admin

Company Admins (`ADMIN`) manage tenant master data (branches, departments, job positions, shifts, public holidays, leave types), user roles, the non-salary employee directory, and audit logs. By strict separation-of-duties policy (`ForbidAdminOnPayroll`), Company Admins are **blocked (`403 Forbidden`)** from viewing, editing, or exporting any employee salary, bank/tax profile, payroll period, or payslip data. On face enrollment, Company Admins have read-only visibility and cannot capture, replace, or delete master face photos.

## Human Capital (HC)

HC (`HC`) manages operational HR and compensation: full employee directory including salary and bank/tax profiles, master face enrollment management (for any employee), attendance monitoring and correction review, leave approvals (for any employee except their own requests), payroll period creation through finalization and PDF/Excel exports, recruitment manpower/pipeline/onboarding, and KPI target management (except on themselves). HC may assign any employee's `reports_to_id`, including assigning their own direct manager to someone else.

## Direct Manager

A Direct Manager is an employee (`KARYAWAN` role) who has one or more subordinates linked via `reports_to_id`. Direct Managers review leave requests and attendance corrections for their direct reports, submit manpower requests, and create, update, score, or delete quarterly KPIs for their direct reports. They cannot access company-wide payroll or other teams' private records.

## Employee

Employees (`KARYAWAN`) have self-service access: enrolling, replacing, or deleting their own master face photo; clocking in and out with selfie verification; viewing personal attendance history and monthly calendar; submitting partial or full attendance corrections; checking leave balances and submitting or cancelling leave requests; updating actual realizations on their own KPIs; and viewing or downloading their own finalized payslip PDFs.
