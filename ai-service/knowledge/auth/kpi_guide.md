---
title: Quarterly KPI Guide and Scoring
audience: auth
updated: 2026-12-07
---

## Who Can Create and Review KPIs

Quarterly KPI targets are managed per employee, quarter (`1`–`4`), and year. **HC** (for any employee except themselves) and **Direct Managers** (for their direct reports) can create, edit, score, and delete KPI targets. Self-management and self-scoring are strictly blocked for everyone, including HC. Employees can view their own KPI summary and submit `actual_metric` realization updates on their assigned targets.

## Weight Allocation Rules

Each KPI item carries a `weight_percentage` between `1` and `100`. The sum of weights across all KPI targets for one employee in a given `(quarter, year)` cannot exceed **100%**. When creating a target in the UI, the **Add KPI Target** button is disabled with an inline explanation if data is still loading, no employee is selected, the user is viewing their own profile, the quarterly weight has already reached 100%, or a query error occurred.

## Scoring Formula and Performance Categories

Reviewers assign a numeric `score` from `0` to `100` along with optional written `feedback`. The overall quarterly `weighted_score` is computed as:

`weighted_score = round(sum(score * weight_percentage / 100), 2)`

Based on `total_weight` and `weighted_score`, Nakama HRIS assigns one of five performance categories:
- **No Targets:** `total_weight <= 0`
- **Exceeds Expectations:** `weighted_score >= 90`
- **Meets Expectations:** `weighted_score >= 75` and `< 90`
- **Needs Improvement:** `weighted_score >= 60` and `< 75`
- **Below Expectations:** `weighted_score < 60`
