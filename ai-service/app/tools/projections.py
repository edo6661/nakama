"""Minimal safe projections of Go API payloads for own-data chatbot tools.

Input models use `extra="ignore"` so sensitive fields (NIK, NPWP, bank, BPJS numbers,
face/photo urls, coordinates, ids) are never parsed, let alone forwarded to the model.
"""

from __future__ import annotations

import re
from datetime import UTC, datetime, timedelta, timezone

from pydantic import BaseModel, ConfigDict, Field

WIB = timezone(timedelta(hours=7), name="WIB")

_TAG_RE = re.compile(r"</?\s*untrusted_[a-z_]*\s*>", re.I)
_CTRL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def format_idr(value: int) -> str:
    """Format rupiah with dot grouping and no currency prefix (12.000.000)."""
    return f"{value:,}".replace(",", ".")


def clip_text(raw: str | None, limit: int = 160) -> str | None:
    """Neutralize delimiter tags/control chars in user-entered text and cap its length."""
    if raw is None:
        return None
    cleaned = " ".join(_CTRL_RE.sub(" ", _TAG_RE.sub("", raw)).split())
    if not cleaned:
        return None
    return cleaned if len(cleaned) <= limit else cleaned[: limit - 3].rstrip() + "..."


def to_wib_time(raw: str | None) -> str | None:
    """Render an ISO timestamp as HH:MM WIB."""
    if not raw:
        return None
    try:
        parsed = datetime.fromisoformat(raw)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed.astimezone(WIB).strftime("%H:%M")


def to_date(raw: str | None) -> str | None:
    """Keep only the YYYY-MM-DD part of a date or timestamp."""
    if not raw or len(raw) < 10:
        return None
    candidate = raw[:10]
    return candidate if re.fullmatch(r"\d{4}-\d{2}-\d{2}", candidate) else None


class _In(BaseModel):
    model_config = ConfigDict(extra="ignore")


class _Out(BaseModel):
    model_config = ConfigDict(extra="forbid")


# ---------- profile ----------


class _BranchIn(_In):
    name: str | None = None


class ProfileIn(_In):
    full_name: str = ""
    position_name: str | None = None
    department_name: str | None = None
    branch: _BranchIn | None = None
    reports_to_name: str | None = None
    employment_status: str | None = None
    status: str | None = None
    join_date: str | None = None
    shift_name: str | None = None
    shift_start_time: str | None = None
    shift_end_time: str | None = None
    is_manager: bool = False


class ProfileOut(_Out):
    full_name: str | None
    position: str | None
    department: str | None
    branch: str | None
    direct_manager_and_leave_approver: str | None
    employment_status: str | None
    status: str | None
    join_date: str | None
    shift: str | None
    is_people_manager: bool


def _shift_label(name: str | None, start: str | None, end: str | None) -> str | None:
    if not name:
        return None
    hours = f" ({start}-{end} WIB)" if start else ""
    return clip_text(f"{name}{hours}", 80)


def project_profile(src: ProfileIn) -> ProfileOut:
    shift = _shift_label(src.shift_name, src.shift_start_time, src.shift_end_time)
    return ProfileOut(
        full_name=clip_text(src.full_name, 80),
        position=clip_text(src.position_name, 80),
        department=clip_text(src.department_name, 80),
        branch=clip_text(src.branch.name if src.branch else None, 80),
        direct_manager_and_leave_approver=clip_text(src.reports_to_name, 80),
        employment_status=src.employment_status,
        status=src.status,
        join_date=to_date(src.join_date),
        shift=shift,
        is_people_manager=src.is_manager,
    )


# ---------- leave ----------


class LeaveBalanceIn(_In):
    leave_type_name: str = ""
    period_year: int = 0
    balance: int = 0
    used: int = 0
    remaining: int = 0


class LeaveBalanceOut(_Out):
    leave_type: str | None
    year: int
    entitlement_days: int
    used_days: int
    remaining_days: int


class LeaveBalancesOut(_Out):
    balances: list[LeaveBalanceOut]


def project_leave_balances(src: list[LeaveBalanceIn]) -> LeaveBalancesOut:
    return LeaveBalancesOut(
        balances=[
            LeaveBalanceOut(
                leave_type=clip_text(item.leave_type_name, 60),
                year=item.period_year,
                entitlement_days=item.balance,
                used_days=item.used,
                remaining_days=item.remaining,
            )
            for item in src[:10]
        ]
    )


class LeaveRequestIn(_In):
    leave_type_name: str = ""
    start_date: str | None = None
    end_date: str | None = None
    total_days: int = 0
    reason: str | None = None
    status: str = ""
    review_note: str | None = None
    created_at: str | None = None


class LeaveRequestOut(_Out):
    leave_type: str | None
    start_date: str | None
    end_date: str | None
    total_days: int
    status: str
    my_reason: str | None
    reviewer_note: str | None
    submitted_on: str | None


class LeaveRequestsOut(_Out):
    total_matching: int
    requests: list[LeaveRequestOut]


def project_leave_requests(
    src: list[LeaveRequestIn], *, limit: int, status: str | None
) -> LeaveRequestsOut:
    matching = [item for item in src if status is None or item.status == status]
    matching.sort(key=lambda item: item.created_at or "", reverse=True)
    return LeaveRequestsOut(
        total_matching=len(matching),
        requests=[
            LeaveRequestOut(
                leave_type=clip_text(item.leave_type_name, 60),
                start_date=to_date(item.start_date),
                end_date=to_date(item.end_date),
                total_days=item.total_days,
                status=item.status,
                my_reason=clip_text(item.reason),
                reviewer_note=clip_text(item.review_note),
                submitted_on=to_date(item.created_at),
            )
            for item in matching[:limit]
        ],
    )


# ---------- attendance ----------


class _AttendanceRowIn(_In):
    attendance_date: str | None = None
    clock_in: str | None = None
    clock_out: str | None = None
    status: str = ""


class _ShiftIn(_In):
    name: str | None = None
    start_time: str | None = None
    end_time: str | None = None
    late_tolerance_minutes: int | None = None


class AttendanceTodayIn(_In):
    attendance: _AttendanceRowIn | None = None
    shift: _ShiftIn | None = None
    is_day_off: bool = False


class AttendanceTodayOut(_Out):
    date_wib: str
    is_day_off: bool
    clocked_in: bool
    clock_in_wib: str | None
    clock_out_wib: str | None
    status: str | None
    shift: str | None
    late_tolerance_minutes: int | None


def project_attendance_today(src: AttendanceTodayIn, *, now: datetime) -> AttendanceTodayOut:
    row = src.attendance
    shift = (
        _shift_label(src.shift.name, src.shift.start_time, src.shift.end_time)
        if src.shift
        else None
    )
    clock_in = to_wib_time(row.clock_in) if row else None
    return AttendanceTodayOut(
        date_wib=now.astimezone(WIB).strftime("%Y-%m-%d"),
        is_day_off=src.is_day_off,
        clocked_in=clock_in is not None,
        clock_in_wib=clock_in,
        clock_out_wib=to_wib_time(row.clock_out) if row else None,
        status=row.status if row and row.status else None,
        shift=shift,
        late_tolerance_minutes=src.shift.late_tolerance_minutes if src.shift else None,
    )


class AttendanceHistoryIn(_In):
    items: list[_AttendanceRowIn] = Field(default_factory=list)
    total: int = 0


class AttendanceSummaryOut(_Out):
    month: str
    recorded_days: int
    present: int
    late: int
    alpha: int
    leave: int
    sick: int
    late_dates: list[str]
    alpha_dates: list[str]


def project_attendance_summary(src: AttendanceHistoryIn, *, month: str) -> AttendanceSummaryOut:
    counts: dict[str, int] = {}
    late_dates: list[str] = []
    alpha_dates: list[str] = []
    for row in src.items:
        status = row.status.upper()
        counts[status] = counts.get(status, 0) + 1
        day = to_date(row.attendance_date)
        if day and status == "LATE":
            late_dates.append(day)
        elif day and status == "ALPHA":
            alpha_dates.append(day)
    return AttendanceSummaryOut(
        month=month,
        recorded_days=len(src.items),
        present=counts.get("PRESENT", 0),
        late=counts.get("LATE", 0),
        alpha=counts.get("ALPHA", 0),
        leave=counts.get("LEAVE", 0),
        sick=counts.get("SICK", 0),
        late_dates=sorted(late_dates)[:31],
        alpha_dates=sorted(alpha_dates)[:31],
    )


# ---------- payroll ----------


class PayslipIn(_In):
    period_month: int = 0
    period_year: int = 0
    period_status: str | None = None
    basic_salary: int = 0
    allowance: int = 0
    taxable_gross: int = 0
    working_days: int = 0
    alpha_count: int = 0
    alpha_cut: int = 0
    bpjs_kes_cut: int = 0
    bpjs_tk_cut: int = 0
    pph21_ter_cut: int = 0
    take_home_pay: int = 0
    ter_category: str | None = None


class PayslipOut(_Out):
    period: str
    period_status: str | None
    basic_salary_idr: str
    allowance_idr: str
    gross_idr: str
    working_days: int
    alpha_days: int
    alpha_deduction_idr: str
    bpjs_kesehatan_deduction_idr: str
    bpjs_ketenagakerjaan_deduction_idr: str
    pph21_ter_deduction_idr: str
    total_deductions_idr: str
    take_home_pay_idr: str
    ter_category: str | None
    payslips_available: int


def project_latest_payslip(src: list[PayslipIn]) -> PayslipOut | None:
    if not src:
        return None
    latest = max(src, key=lambda slip: (slip.period_year, slip.period_month))
    deductions = latest.alpha_cut + latest.bpjs_kes_cut + latest.bpjs_tk_cut + latest.pph21_ter_cut
    gross = latest.taxable_gross or (latest.basic_salary + latest.allowance)
    return PayslipOut(
        period=f"{latest.period_year:04d}-{latest.period_month:02d}",
        period_status=latest.period_status,
        basic_salary_idr=format_idr(latest.basic_salary),
        allowance_idr=format_idr(latest.allowance),
        gross_idr=format_idr(gross),
        working_days=latest.working_days,
        alpha_days=latest.alpha_count,
        alpha_deduction_idr=format_idr(latest.alpha_cut),
        bpjs_kesehatan_deduction_idr=format_idr(latest.bpjs_kes_cut),
        bpjs_ketenagakerjaan_deduction_idr=format_idr(latest.bpjs_tk_cut),
        pph21_ter_deduction_idr=format_idr(latest.pph21_ter_cut),
        total_deductions_idr=format_idr(deductions),
        take_home_pay_idr=format_idr(latest.take_home_pay),
        ter_category=latest.ter_category,
        payslips_available=len(src),
    )


# ---------- kpi ----------


class _KPIItemIn(_In):
    title: str = ""
    weight_percentage: int = 0
    score: int | None = None


class KPISummaryIn(_In):
    quarter: int = 0
    year: int = 0
    items: list[_KPIItemIn] = Field(default_factory=list)
    total_weight: int = 0
    weighted_score: int | float = 0
    performance_category: str | None = None


class KPIItemOut(_Out):
    title: str | None
    weight_percent: int
    score: int | None


class KPISummaryOut(_Out):
    period: str
    weighted_score: int | float
    performance_category: str | None
    total_weight_percent: int
    items: list[KPIItemOut]


def project_kpi_summary(src: KPISummaryIn) -> KPISummaryOut:
    return KPISummaryOut(
        period=f"Q{src.quarter} {src.year}",
        weighted_score=src.weighted_score,
        performance_category=src.performance_category,
        total_weight_percent=src.total_weight,
        items=[
            KPIItemOut(
                title=clip_text(item.title, 100),
                weight_percent=item.weight_percentage,
                score=item.score,
            )
            for item in src.items[:10]
        ],
    )


# ---------- pending items ----------


class _PersonalStatsIn(_In):
    employee_id: str | None = None
    is_manager: bool = False
    direct_reports_count: int = 0
    pending_team_leaves: int = 0
    pending_team_corrections: int = 0


class _OrgStatsIn(_In):
    pending_leave_approvals: int = 0
    pending_corrections: int = 0
    pending_manpower_requests: int = 0


class DashboardSummaryIn(_In):
    role: str = ""
    personal_stats: _PersonalStatsIn | None = None
    org_stats: _OrgStatsIn | None = None


class CorrectionRowIn(_In):
    employee_id: str | None = None
    status: str = ""


class CorrectionListIn(_In):
    items: list[CorrectionRowIn] = Field(default_factory=list)


class PendingItemsOut(_Out):
    my_pending_leave_requests: int | None
    my_pending_attendance_corrections: int | None
    is_people_manager: bool
    team_leave_requests_awaiting_my_review: int | None
    team_corrections_awaiting_my_review: int | None
    company_leave_requests_awaiting_hc: int | None
    company_corrections_awaiting_hc: int | None
    company_manpower_requests_awaiting_hc: int | None
