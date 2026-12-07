"""Read-only LangChain tools that answer questions about the signed-in user's own data."""

from __future__ import annotations

import logging
import re
from calendar import monthrange
from collections.abc import Awaitable, Callable, Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Literal

from langchain_core.tools import BaseTool, StructuredTool
from pydantic import BaseModel, ConfigDict, Field, JsonValue, ValidationError, field_validator

from app.tools.http_client import (
    ApiResult,
    OwnDataApiClient,
    ToolRequestBlockedError,
    ToolStatus,
)
from app.tools.projections import (
    WIB,
    AttendanceHistoryIn,
    AttendanceTodayIn,
    CorrectionListIn,
    DashboardSummaryIn,
    KPISummaryIn,
    LeaveBalanceIn,
    LeaveRequestIn,
    PayslipIn,
    PendingItemsOut,
    ProfileIn,
    project_attendance_summary,
    project_attendance_today,
    project_kpi_summary,
    project_latest_payslip,
    project_leave_balances,
    project_leave_requests,
    project_profile,
)

logger = logging.getLogger("ai_service.tools")

MAX_TOOL_CALLS_PER_TURN = 3

_MONTH_RE = re.compile(r"(\d{4})-(0[1-9]|1[0-2])")
_UUID_RE = re.compile(r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}")


class ToolResult(BaseModel):
    """Projected tool outcome handed to the answer prompt as untrusted data."""

    tool: str
    status: ToolStatus
    data: dict[str, JsonValue] | None = None


class NoArgs(BaseModel):
    """Tools without parameters; extra keys from the model are rejected."""

    model_config = ConfigDict(extra="forbid")


class LeaveRequestsArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    limit: int = Field(default=5, ge=1, le=10, description="How many recent requests, 1-10.")
    status: Literal["PENDING", "APPROVED", "REJECTED", "CANCELLED"] | None = Field(
        default=None,
        description="Optional status filter.",
    )


class AttendanceSummaryArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    month: str | None = Field(
        default=None,
        description="Month as YYYY-MM (WIB). Omit for the current month.",
    )

    @field_validator("month")
    @classmethod
    def _validate_month(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        match = _MONTH_RE.fullmatch(cleaned)
        if match is None:
            raise ValueError("month must match YYYY-MM")
        now = datetime.now(UTC).astimezone(WIB)
        year, month = int(match.group(1)), int(match.group(2))
        if year < 2000 or (year, month) > (now.year, now.month):
            raise ValueError("month must not be in the future")
        return cleaned


ToolRunner = Callable[[OwnDataApiClient, BaseModel], Awaitable[ToolResult]]


@dataclass(frozen=True)
class OwnDataToolSpec:
    """One allow-listed read-only capability exposed to the tool-calling model."""

    name: str
    description: str
    args_schema: type[BaseModel]
    runner: ToolRunner


def _fail(tool: str, status: ToolStatus) -> ToolResult:
    return ToolResult(tool=tool, status=status)


def _ok(tool: str, payload: BaseModel) -> ToolResult:
    return ToolResult(tool=tool, status="ok", data=payload.model_dump(mode="json"))


def _parse_list[ModelT: BaseModel](model: type[ModelT], data: JsonValue) -> list[ModelT]:
    if not isinstance(data, list):
        return []
    return [model.model_validate(item) for item in data if isinstance(item, dict)]


async def _run_profile(client: OwnDataApiClient, _: BaseModel) -> ToolResult:
    name = "get_my_profile"
    res = await client.get_json("/employees/me")
    if res.status != "ok":
        return _fail(name, res.status)
    return _ok(name, project_profile(ProfileIn.model_validate(res.data)))


async def _run_leave_balance(client: OwnDataApiClient, _: BaseModel) -> ToolResult:
    name = "get_my_leave_balance"
    res = await client.get_json("/leaves/balances/me")
    if res.status != "ok":
        return _fail(name, res.status)
    return _ok(name, project_leave_balances(_parse_list(LeaveBalanceIn, res.data)))


async def _run_leave_requests(client: OwnDataApiClient, args: BaseModel) -> ToolResult:
    name = "get_my_leave_requests"
    if not isinstance(args, LeaveRequestsArgs):
        return _fail(name, "invalid_args")
    res = await client.get_json("/leaves/requests/me")
    if res.status != "ok":
        return _fail(name, res.status)
    projected = project_leave_requests(
        _parse_list(LeaveRequestIn, res.data),
        limit=args.limit,
        status=args.status,
    )
    return _ok(name, projected)


async def _run_attendance_today(client: OwnDataApiClient, _: BaseModel) -> ToolResult:
    name = "get_my_attendance_today"
    res = await client.get_json("/attendance/today")
    if res.status != "ok":
        return _fail(name, res.status)
    projected = project_attendance_today(
        AttendanceTodayIn.model_validate(res.data),
        now=datetime.now(UTC),
    )
    return _ok(name, projected)


async def _run_attendance_summary(client: OwnDataApiClient, args: BaseModel) -> ToolResult:
    name = "get_my_attendance_summary"
    if not isinstance(args, AttendanceSummaryArgs):
        return _fail(name, "invalid_args")
    month = args.month or datetime.now(UTC).astimezone(WIB).strftime("%Y-%m")
    year, mon = int(month[:4]), int(month[5:7])
    last_day = monthrange(year, mon)[1]
    res = await client.get_json(
        "/attendance/my-history",
        {
            "start_date": f"{month}-01",
            "end_date": f"{month}-{last_day:02d}",
            "limit": "100",
        },
    )
    if res.status != "ok":
        return _fail(name, res.status)
    projected = project_attendance_summary(
        AttendanceHistoryIn.model_validate(res.data),
        month=month,
    )
    return _ok(name, projected)


async def _run_latest_payslip(client: OwnDataApiClient, _: BaseModel) -> ToolResult:
    name = "get_my_latest_payslip"
    res = await client.get_json("/payroll/my-payslips")
    if res.status != "ok":
        return _fail(name, res.status)
    projected = project_latest_payslip(_parse_list(PayslipIn, res.data))
    if projected is None:
        return _fail(name, "not_found")
    return _ok(name, projected)


async def _run_kpi_summary(client: OwnDataApiClient, _: BaseModel) -> ToolResult:
    name = "get_my_kpi_summary"
    res = await client.get_json("/kpis/me")
    if res.status != "ok":
        return _fail(name, res.status)
    return _ok(name, project_kpi_summary(KPISummaryIn.model_validate(res.data)))


def _count_pending_own_leaves(res: ApiResult) -> int | None:
    if res.status != "ok":
        return None
    return sum(1 for item in _parse_list(LeaveRequestIn, res.data) if item.status == "PENDING")


async def _run_pending_items(client: OwnDataApiClient, _: BaseModel) -> ToolResult:
    name = "get_my_pending_items"
    summary_res = await client.get_json("/dashboard/summary")
    if summary_res.status != "ok":
        return _fail(name, summary_res.status)
    summary = DashboardSummaryIn.model_validate(summary_res.data)
    personal = summary.personal_stats
    is_hc = summary.role.strip().upper() == "HC"

    own_leaves: int | None = None
    own_corrections: int | None = None
    if personal is not None:
        own_leaves = _count_pending_own_leaves(await client.get_json("/leaves/requests/me"))
        employee_id = (personal.employee_id or "").strip()
        if _UUID_RE.fullmatch(employee_id):
            corr_res = await client.get_json(
                "/attendance/corrections",
                {"status": "PENDING", "employee_id": employee_id, "limit": "100"},
            )
            if corr_res.status == "ok":
                corrections = CorrectionListIn.model_validate(corr_res.data)
                # only count rows that really belong to the caller
                own_corrections = sum(
                    1
                    for row in corrections.items
                    if row.employee_id == employee_id and row.status == "PENDING"
                )

    org = summary.org_stats if is_hc else None
    is_manager = personal.is_manager if personal else False
    projected = PendingItemsOut(
        my_pending_leave_requests=own_leaves,
        my_pending_attendance_corrections=own_corrections,
        is_people_manager=is_manager,
        team_leave_requests_awaiting_my_review=(
            personal.pending_team_leaves if personal and is_manager else None
        ),
        team_corrections_awaiting_my_review=(
            personal.pending_team_corrections if personal and is_manager else None
        ),
        company_leave_requests_awaiting_hc=org.pending_leave_approvals if org else None,
        company_corrections_awaiting_hc=org.pending_corrections if org else None,
        company_manpower_requests_awaiting_hc=org.pending_manpower_requests if org else None,
    )
    return _ok(name, projected)


OWN_DATA_TOOLS: tuple[OwnDataToolSpec, ...] = (
    OwnDataToolSpec(
        name="get_my_profile",
        description=(
            "The user's own employee profile: name, position, department, branch, shift, "
            "employment status, and direct manager (who approves their leave)."
        ),
        args_schema=NoArgs,
        runner=_run_profile,
    ),
    OwnDataToolSpec(
        name="get_my_leave_balance",
        description="The user's own leave balance per leave type: entitlement, used, remaining.",
        args_schema=NoArgs,
        runner=_run_leave_balance,
    ),
    OwnDataToolSpec(
        name="get_my_leave_requests",
        description="The user's own recent leave requests with dates, status, and reviewer note.",
        args_schema=LeaveRequestsArgs,
        runner=_run_leave_requests,
    ),
    OwnDataToolSpec(
        name="get_my_attendance_today",
        description="Whether the user clocked in/out today, times (WIB), status, and shift.",
        args_schema=NoArgs,
        runner=_run_attendance_today,
    ),
    OwnDataToolSpec(
        name="get_my_attendance_summary",
        description="The user's own attendance counts (present/late/alpha/leave/sick) for a month.",
        args_schema=AttendanceSummaryArgs,
        runner=_run_attendance_summary,
    ),
    OwnDataToolSpec(
        name="get_my_latest_payslip",
        description=(
            "The user's own latest finalized payslip: gross, deductions (alpha, BPJS, "
            "PPh 21 TER), and take-home pay."
        ),
        args_schema=NoArgs,
        runner=_run_latest_payslip,
    ),
    OwnDataToolSpec(
        name="get_my_kpi_summary",
        description="The user's own current-quarter KPI score, category, and KPI items.",
        args_schema=NoArgs,
        runner=_run_kpi_summary,
    ),
    OwnDataToolSpec(
        name="get_my_pending_items",
        description=(
            "Counts of the user's own pending leave/corrections and, for approvers, "
            "requests waiting for their review."
        ),
        args_schema=NoArgs,
        runner=_run_pending_items,
    ),
)

TOOL_REGISTRY: Mapping[str, OwnDataToolSpec] = {spec.name: spec for spec in OWN_DATA_TOOLS}


def _log_tool(tool: str, status: ToolStatus) -> None:
    logger.info(
        "chat tool executed",
        extra={"event": "chat_tool", "tool": tool, "status": status},
    )


async def execute_tool_call(
    name: str,
    raw_args: Mapping[str, object],
    client: OwnDataApiClient | None,
) -> ToolResult:
    """Validate model-provided args strictly, then run one allow-listed read-only tool."""
    spec = TOOL_REGISTRY.get(name)
    if spec is None:
        _log_tool("unknown", "invalid_args")
        return _fail("unknown", "invalid_args")
    try:
        args = spec.args_schema.model_validate(dict(raw_args))
    except ValidationError:
        _log_tool(spec.name, "invalid_args")
        return _fail(spec.name, "invalid_args")
    if client is None:
        _log_tool(spec.name, "unauthorized")
        return _fail(spec.name, "unauthorized")
    try:
        result = await spec.runner(client, args)
    except ToolRequestBlockedError:
        logger.warning(
            "chat tool request blocked by allow-list",
            extra={"event": "chat_tool_blocked", "tool": spec.name, "status": "blocked"},
        )
        result = _fail(spec.name, "unavailable")
    except ValidationError:
        result = _fail(spec.name, "unavailable")
    _log_tool(spec.name, result.status)
    return result


def _make_coroutine(
    spec: OwnDataToolSpec,
    client: OwnDataApiClient | None,
) -> Callable[..., Awaitable[str]]:
    async def _invoke(**kwargs: object) -> str:
        result = await execute_tool_call(spec.name, kwargs, client)
        return result.model_dump_json()

    return _invoke


def build_langchain_tools(client: OwnDataApiClient | None) -> list[BaseTool]:
    """Expose the allow-listed specs as LangChain tools (schemas for binding + executors)."""
    return [
        StructuredTool.from_function(
            coroutine=_make_coroutine(spec, client),
            name=spec.name,
            description=spec.description,
            args_schema=spec.args_schema,
        )
        for spec in OWN_DATA_TOOLS
    ]


_FAKE_ROUTES: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"payslip|slip gaji|take.?home|gaji|salary", re.I), "get_my_latest_payslip"),
    (re.compile(r"(leave|cuti).*(balance|left|sisa)|(sisa|balance).*(leave|cuti)", re.I),
     "get_my_leave_balance"),
    (re.compile(r"leave|cuti", re.I), "get_my_leave_requests"),
    (re.compile(r"today|hari ini|clock", re.I), "get_my_attendance_today"),
    (re.compile(r"attendance|absensi|late|terlambat|alpha", re.I), "get_my_attendance_summary"),
    (re.compile(r"kpi", re.I), "get_my_kpi_summary"),
    (re.compile(r"pending|approval|persetujuan|review", re.I), "get_my_pending_items"),
    (re.compile(r"manager|atasan|profile|profil|position|jabatan|department", re.I),
     "get_my_profile"),
)


def fake_tool_selection(question: str) -> list[tuple[str, dict[str, object]]]:
    """Deterministic keyword routing used only when AI_FAKE_LLM=true."""
    for pattern, tool_name in _FAKE_ROUTES:
        if pattern.search(question):
            return [(tool_name, {})]
    return []


def unique_calls(
    calls: Sequence[tuple[str, dict[str, object]]],
    *,
    limit: int = MAX_TOOL_CALLS_PER_TURN,
) -> list[tuple[str, dict[str, object]]]:
    """Drop duplicate (name, args) pairs and cap the number of calls per turn."""
    seen: set[str] = set()
    unique: list[tuple[str, dict[str, object]]] = []
    for name, args in calls:
        key = f"{name}:{sorted((k, repr(v)) for k, v in args.items())}"
        if key in seen:
            continue
        seen.add(key)
        unique.append((name, args))
        if len(unique) >= limit:
            break
    return unique
