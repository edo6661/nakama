---
title: Nakama HRIS Features Overview
audience: public
updated: 2026-12-07
---

## Core HR and Multi-Tenancy

Nakama HRIS supports multiple companies within one deployment. Super Admins manage tenant companies and global platform settings, while each company administers its own branches, departments, job positions, shifts, public holidays, leave types, and user role assignments.

## Biometric Geofenced Attendance

Employees enroll a master face profile using in-browser webcam capture. Daily clock-in and clock-out verify two factors: GPS proximity against the assigned branch geofence radius (Haversine distance) and facial similarity against the enrolled master embedding (cosine similarity). Employees can view personal history with selfie thumbnails, inspect a monthly attendance calendar, and submit partial or full attendance correction requests. A scheduled daily job evaluates unexcused absences at 23:59 WIB.

## Leave Management and Approval Hierarchy

Leave requests automatically compute effective working days by excluding weekends and company holidays, validate overlapping dates, and check leave ledger balances. Employees must have an assigned direct manager (`reports_to`) before submitting leave. Direct managers and HC review requests, with mandatory rejection reasons stored and surfaced to requesters.

## Indonesian Regulatory Payroll Engine

The payroll engine processes full-month periods through a four-stage lifecycle (`DRAFT`, `CALCULATED`, `REVIEWED_BY_HC`, and `FINALIZED`). It computes alpha deductions, BPJS Kesehatan and BPJS Ketenagakerjaan contributions (respecting statutory wage caps), and monthly PPh 21 withholding using PP 58/2023 TER categories (A, B, C) from database rate brackets. Finalizing locks immutable payslip snapshots and generates PDF payslips stored in S3-compatible object storage.

## Recruitment, Onboarding, and KPIs

Hiring begins with manpower requests and published job listings on public company career pages (`/careers/:companyCode`). Applicants can optionally auto-fill their application profile from an uploaded CV PDF or DOCX before reviewing and submitting. HC tracks candidates through a Kanban pipeline, issues offering letter PDFs with saved terms, and converts hired candidates into active employee accounts in an atomic transaction. Quarterly KPIs let managers and HC assign weighted targets (up to 100% per quarter), employees submit realizations, and reviewers score performance.
