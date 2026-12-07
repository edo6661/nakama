"""GET-only, host + path allow-listed client used by own-data chatbot tools."""

from __future__ import annotations

import json
import re
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Final, Literal

import httpx
from pydantic import JsonValue, TypeAdapter, ValidationError

ToolStatus = Literal[
    "ok",
    "forbidden",
    "not_found",
    "unauthorized",
    "unavailable",
    "invalid_args",
]

# the only http method that exists in this module; tools are read-only by construction
_METHOD: Final = "GET"

# exact paths relative to AI_TOOL_API_BASE_URL and the query keys each one may carry
ALLOWED_GET_PATHS: Final[Mapping[str, frozenset[str]]] = {
    "/employees/me": frozenset(),
    "/leaves/balances/me": frozenset(),
    "/leaves/requests/me": frozenset(),
    "/attendance/today": frozenset(),
    "/attendance/my-history": frozenset({"start_date", "end_date", "limit"}),
    "/payroll/my-payslips": frozenset(),
    "/kpis/me": frozenset(),
    "/dashboard/summary": frozenset(),
    "/attendance/corrections": frozenset({"status", "employee_id", "limit"}),
}

_BEARER_RE = re.compile(r"Bearer [A-Za-z0-9._~+/=-]{20,4096}")
_QUERY_VALUE_RE = re.compile(r"[A-Za-z0-9_-]{1,64}")
_JSON_ADAPTER: TypeAdapter[JsonValue] = TypeAdapter(JsonValue)


class ToolRequestBlockedError(Exception):
    """Raised before any network i/o when a request would leave the allow-list."""


@dataclass(frozen=True)
class ApiResult:
    """Outcome of one allow-listed GET; `data` is the envelope `data` field on success."""

    status: ToolStatus
    data: JsonValue = None


def normalize_bearer(raw: str | None) -> str | None:
    """Accept only a well-formed `Bearer <token>` value; anything else disables tools."""
    if raw is None:
        return None
    candidate = raw.strip()
    return candidate if _BEARER_RE.fullmatch(candidate) else None


def _status_from_http(code: int) -> ToolStatus:
    if 200 <= code < 300:
        return "ok"
    if code == 401:
        return "unauthorized"
    if code == 403:
        return "forbidden"
    if code == 404:
        return "not_found"
    if code in (400, 422):
        return "invalid_args"
    return "unavailable"


class OwnDataApiClient:
    """Calls the Go API with the caller's own bearer token, GET-only and allow-listed."""

    def __init__(
        self,
        *,
        base_url: str,
        bearer: str,
        timeout_s: float,
        max_response_bytes: int,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        base = httpx.URL(base_url.strip().rstrip("/"))
        if base.scheme not in ("http", "https") or not base.host:
            raise ToolRequestBlockedError("tool api base url must be an absolute http(s) url")
        if base.query or base.fragment or base.userinfo:
            raise ToolRequestBlockedError("tool api base url must not carry query/credentials")
        if normalize_bearer(bearer) is None:
            raise ToolRequestBlockedError("invalid bearer token format")
        self._base = base
        self._base_path = base.path.rstrip("/")
        self._bearer = bearer.strip()
        self._timeout = httpx.Timeout(timeout_s)
        self._max_bytes = max_response_bytes
        self._transport = transport

    def __repr__(self) -> str:
        return f"OwnDataApiClient(host={self._base.host!r}, bearer=<redacted>)"

    def build_url(self, path: str, params: Mapping[str, str] | None = None) -> httpx.URL:
        """Resolve an allow-listed path; raises before i/o for anything else."""
        allowed_keys = ALLOWED_GET_PATHS.get(path)
        if allowed_keys is None:
            raise ToolRequestBlockedError("path is not allow-listed")
        query = dict(params or {})
        for key, value in query.items():
            if key not in allowed_keys or not _QUERY_VALUE_RE.fullmatch(value):
                raise ToolRequestBlockedError("query parameter is not allow-listed")

        url = self._base.copy_with(path=self._base_path + path)
        if query:
            url = url.copy_merge_params(query)
        # defense in depth: the token may only ever travel to the configured api origin
        if (
            url.scheme != self._base.scheme
            or url.host != self._base.host
            or url.port != self._base.port
            or url.path != self._base_path + path
        ):
            raise ToolRequestBlockedError("resolved url escaped the allow-list")
        return url

    async def get_json(self, path: str, params: Mapping[str, str] | None = None) -> ApiResult:
        """Perform one GET and return the parsed envelope `data` with a coarse status."""
        url = self.build_url(path, params)
        headers = {"Authorization": self._bearer, "Accept": "application/json"}
        try:
            async with (
                httpx.AsyncClient(
                    timeout=self._timeout,
                    follow_redirects=False,
                    trust_env=False,
                    transport=self._transport,
                ) as client,
                client.stream(_METHOD, url, headers=headers) as resp,
            ):
                status = _status_from_http(resp.status_code)
                if status != "ok":
                    return ApiResult(status=status)
                body = bytearray()
                async for chunk in resp.aiter_bytes():
                    body.extend(chunk)
                    if len(body) > self._max_bytes:
                        return ApiResult(status="unavailable")
        except httpx.HTTPError:
            return ApiResult(status="unavailable")

        try:
            envelope = _JSON_ADAPTER.validate_python(json.loads(bytes(body)))
        except (ValueError, ValidationError):
            return ApiResult(status="unavailable")
        if not isinstance(envelope, dict) or envelope.get("success") is not True:
            return ApiResult(status="unavailable")
        return ApiResult(status="ok", data=envelope.get("data"))
