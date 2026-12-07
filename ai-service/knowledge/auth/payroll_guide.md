---
title: Payroll Guide, BPJS Caps, and PPh 21 TER
audience: auth
updated: 2026-12-07
---

## Full-Month Payroll Model and Components

Nakama HRIS calculates payroll on a **full-month** basis (there is no mid-month proration by present days). Only **HC** can access payroll periods, salary settings, and payslip generation; Company Admins are strictly blocked (`403 Forbidden`).

Each employee's monthly payslip is computed from:
- **Earnings:** Basic Salary + Fixed Allowance
- **Alpha Deduction:** `round((BasicSalary / WorkingDays) * AlphaCount)`
- **Employee Statutory Deductions:** BPJS Kesehatan (employee share) + BPJS Ketenagakerjaan (employee JHT + JP shares) + Monthly PPh 21 TER (PP 58/2023 based on employee PTKP status)
- **Take-Home Pay:** `BasicSalary + FixedAllowance - AlphaCut - BpjsKesCut - BpjsTkCut - Pph21TerCut`

Monetary amounts in the web UI and PDF payslips are formatted with dot thousand separators (for example `12.000.000`) without an `Rp` prefix.

## BPJS Kesehatan and BPJS Ketenagakerjaan Caps

Statutory BPJS calculations apply official Indonesian wage caps to the fixed monthly wage (`BasicSalary + FixedAllowance`):
- **BPJS Kesehatan (Perpres 64/2020):** 1% employee share and 4% employer share, with the monthly wage basis capped at **12.000.000**.
- **BPJS JHT (PP 46/2015):** 2% employee share and 3.7% employer share, uncapped.
- **BPJS JP (PP 45/2015):** 1% employee share and 2% employer share, with the monthly wage basis capped at **10.547.400**.
- **BPJS JKK and JKM:** Employer-only contributions (0.24% JKK lowest-risk tier and 0.30% JKM).

## PPh 21 TER (PP 58/2023) Categories

Monthly PPh 21 withholding uses the Tarif Efektif Rata-Rata (TER) scheme under PP 58/2023:
- **Category A:** PTKP `TK/0`, `TK/1`, `K/0`
- **Category B:** PTKP `TK/2`, `TK/3`, `K/1`, `K/2`
- **Category C:** PTKP `K/3`

Taxable gross income combines Basic Salary, Fixed Allowance, and taxable employer-paid BPJS benefit objects (BPJS Kesehatan 4% + JKK 0.24% + JKM 0.30%). The matching effective percentage rate is looked up from the `pph21_ter_rates` database table for the employee's TER category and gross bracket, and `PPh 21 = round(TaxableGross * TER_Rate)`.

## Why Take-Home Pay Can Differ Between Months

Even if base salary and fixed allowance stay constant, take-home pay can vary from month to month because:
1. `alpha_count` or the period's `working_days` changed, altering the Alpha deduction.
2. Salary, allowance, or PTKP status was updated before the period was calculated.
3. Changes in taxable gross moved the calculation into a different PP 58/2023 TER rate bracket.

## Payroll Period Lifecycle and Formula Snapshot

A payroll period moves sequentially through `DRAFT` -> `CALCULATED` -> `REVIEWED_BY_HC` -> `FINALIZED`. Non-finalized periods (`DRAFT`, `CALCULATED`, `REVIEWED_BY_HC`) can be recalculated or deleted if needed; once `FINALIZED`, the period is locked as an immutable snapshot and PDF payslips are generated into object storage. Every calculated payslip stores a formula snapshot (`taxable_gross`, `ter_category`, `ter_rate`, `ptkp_status`, `bpjs_kes_basis`, `bpjs_jp_basis`) shown in the "Formula details" section of the payslip breakdown dialog for both HC and employees.
