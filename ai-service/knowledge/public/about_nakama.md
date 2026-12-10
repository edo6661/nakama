---
title: About Nakama HRIS
audience: public
updated: 2026-12-07
---

## What is Nakama HRIS

Nakama HRIS is a multi-tenant Human Resource Information System designed as an engineering portfolio showcase. It supports multiple independent companies (tenants) inside a shared PostgreSQL schema while isolating every operational record by tenant context.

The platform covers the complete employee lifecycle: manpower requests, public job applications with optional CV auto-fill, candidate pipeline management, atomic employee onboarding, face-verified geofenced attendance, leave ledger management, quarterly KPI reviews, and Indonesian regulatory payroll processing.

## Multi-Tenant Data Isolation

Nakama isolates tenant data (for example `NAKAMA` vs `NUSANTARA`) in a shared PostgreSQL database. When a user signs in, the Go API middleware validates their JWT and injects the active `company_id` into the request context so business queries stay strictly scoped per company, while Super Admin platform routes manage tenant companies without company-level employee access.

## Why Nakama HRIS Was Built

Nakama HRIS demonstrates production-minded full-stack and backend engineering patterns beyond basic CRUD applications. Key focus areas include strict multi-tenancy isolation, role-based separation of duties (blocking Company Admins from payroll data), regulatory compliance for Indonesian payroll (PPh 21 TER PP 58/2023 and capped BPJS contributions), on-device biometric face embedding extraction, and an optional Python AI sidecar behind a secure Go API gateway.

## Portfolio Context and Scope

Nakama HRIS is built for technical evaluation and portfolio demonstration. The source is proprietary and public for review only; commercial licensing or custom deployment may be discussed with the author. It runs locally via Docker Compose with seeded multi-tenant demo data and a 1-click Quick-Login switcher on the login page so reviewers can explore Super Admin, Company Admin, Human Capital, Direct Manager, and Employee workflows immediately.
