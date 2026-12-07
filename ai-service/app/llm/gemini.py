"""Centralized Gemini LLM wrapper with error classification, fallback chain, and dev stub."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import logging
import math
import random
import re
import threading
import time
import types
from collections.abc import AsyncIterator, Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from enum import Enum, StrEnum
from functools import lru_cache
from typing import Literal, TypeVar, Union, cast, get_args, get_origin

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage
from langchain_core.tools import BaseTool
from langchain_google_genai import ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings
from pydantic import BaseModel, SecretStr
from pydantic_core import PydanticUndefined

from app.config import FakeFailMode, Settings, get_settings
from app.schemas.common import LLMStateResponse, TokenUsage

logger = logging.getLogger("ai_service.llm")

SchemaT = TypeVar("SchemaT", bound=BaseModel)
ResultT = TypeVar("ResultT")

_DEFAULT_ANTI_HALLUCINATION_SYSTEM = (
    "Follow the provided JSON schema strictly. Use only explicitly provided facts; "
    "return null or empty arrays when information is absent or uncertain."
)

# native fixed dimensions for legacy embedding models without output_dimensionality
_FIXED_EMBEDDING_DIMS: dict[str, int] = {
    "text-embedding-004": 768,
    "models/text-embedding-004": 768,
    "embedding-001": 768,
    "models/embedding-001": 768,
}


class ErrorClass(StrEnum):
    """Normalized provider failure classes driving retry and fallback decisions."""

    TRANSIENT = "TRANSIENT"
    MODEL_UNAVAILABLE = "MODEL_UNAVAILABLE"
    QUOTA_EXHAUSTED = "QUOTA_EXHAUSTED"
    KEY_INVALID = "KEY_INVALID"
    BAD_REQUEST = "BAD_REQUEST"
    SAFETY = "SAFETY"


class LLMState(StrEnum):
    """High-level provider availability state surfaced only to Super Admin."""

    OK = "ok"
    DEGRADED = "degraded"
    QUOTA_EXHAUSTED = "quota_exhausted"
    KEY_INVALID = "key_invalid"


class AIError(Exception):
    """Base typed exception for AI service failures."""

    def __init__(self, code: str, message: str, status_code: int) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


class AIUnavailableError(AIError):
    """Raised when no model can serve the request; maps to HTTP 503 AI_UNAVAILABLE."""

    def __init__(self, message: str = "AI service is currently unavailable") -> None:
        super().__init__(code="AI_UNAVAILABLE", message=message, status_code=503)


class AIQuotaExceededError(AIUnavailableError):
    """Internal quota exhaustion error mapped to generic AI_UNAVAILABLE for public callers."""

    def __init__(self) -> None:
        super().__init__(message="AI service is currently unavailable")


class AIBadOutputError(AIError):
    """Raised on invalid input/safety refusal or unparseable structured output."""

    def __init__(self, message: str = "Unable to produce valid structured output") -> None:
        super().__init__(code="AI_BAD_OUTPUT", message=message, status_code=422)


@dataclass(frozen=True)
class ClassifiedLLMError:
    """Result of classifying a provider exception without storing raw message bodies."""

    error_class: ErrorClass
    http_status: int | None
    error_status: str
    retry_after_s: float | None = None
    is_unknown: bool = False


@dataclass(frozen=True)
class InlineFile:
    """Binary document or image attached inline for multimodal Gemini calls."""

    data: bytes
    mime_type: str


@dataclass(frozen=True)
class LLMResult[ResultT]:
    """Typed response wrapper exposing metadata without logging content."""

    data: ResultT
    usage: TokenUsage
    model_used: str
    fallback_used: bool


@dataclass(frozen=True)
class ToolCallRequest:
    """Tool name + raw args proposed by the model; validated by the caller before use."""

    name: str
    args: dict[str, object]


@dataclass(frozen=True)
class StreamToken:
    """Single streamed token chunk."""

    text: str


@dataclass(frozen=True)
class StreamDone:
    """Final stream event carrying token usage and model metadata."""

    usage: TokenUsage
    model_used: str
    fallback_used: bool


@dataclass(frozen=True)
class StreamError:
    """Typed stream termination event when generation fails."""

    code: str
    message: str


StreamEvent = StreamToken | StreamDone | StreamError


class _SimulatedProviderError(Exception):
    """Internal exception used by AI_FAKE_LLM_FAIL to exercise classify_llm_error."""

    def __init__(
        self,
        *,
        status_code: int,
        error_status: str,
        detail: str = "",
    ) -> None:
        super().__init__(detail or error_status)
        self.status_code = status_code
        self.status = error_status


def _iter_exception_chain(exc: BaseException) -> list[BaseException]:
    chain: list[BaseException] = []
    seen: set[int] = set()
    cur: BaseException | None = exc
    while cur is not None and id(cur) not in seen:
        seen.add(id(cur))
        chain.append(cur)
        cur = cur.__cause__ or cur.__context__
    return chain


def _extract_http_status(chain: Sequence[BaseException]) -> int | None:
    for err in chain:
        for attr in ("status_code", "code"):
            raw = getattr(err, attr, None)
            if isinstance(raw, int) and 100 <= raw <= 599:
                return raw
            raw_val = getattr(raw, "value", None)
            if isinstance(raw_val, int):
                code_val = raw_val
                # grpc status codes (e.g., 7=PERMISSION_DENIED, 8=RESOURCE_EXHAUSTED)
                if code_val == 3:
                    return 400
                if code_val == 5:
                    return 404
                if code_val == 7:
                    return 403
                if code_val == 8:
                    return 429
                if code_val == 16:
                    return 401
                if code_val in (4, 13, 14):
                    return 503
        resp = getattr(err, "response", None)
        if resp is not None:
            resp_code = getattr(resp, "status_code", None)
            if isinstance(resp_code, int) and 100 <= resp_code <= 599:
                return resp_code
    for err in chain:
        match = re.search(r"\b(400|401|403|404|429|500|502|503|504)\b", str(err))
        if match:
            return int(match.group(1))
    return None


def _extract_retry_after(chain: Sequence[BaseException]) -> float | None:
    for err in chain:
        resp = getattr(err, "response", None)
        headers = getattr(resp, "headers", None)
        if headers is not None and hasattr(headers, "get"):
            raw = headers.get("retry-after") or headers.get("Retry-After")
            if raw is not None:
                try:
                    val = float(raw)
                    if val > 0:
                        return min(val, 30.0)
                except ValueError:
                    pass
    return None


def _extract_error_status_token(chain: Sequence[BaseException]) -> str:
    for err in chain:
        status_attr = getattr(err, "status", None)
        if isinstance(status_attr, str) and status_attr.strip():
            return status_attr.strip().upper()
    combined = " ".join(str(err) for err in chain).upper()
    for token in (
        "RESOURCE_EXHAUSTED",
        "API_KEY_INVALID",
        "PERMISSION_DENIED",
        "UNAUTHENTICATED",
        "NOT_FOUND",
        "INVALID_ARGUMENT",
        "UNAVAILABLE",
        "DEADLINE_EXCEEDED",
        "INTERNAL",
        "SAFETY",
    ):
        if token in combined:
            return token
    return "UNKNOWN"


def classify_llm_error(exc: BaseException) -> ClassifiedLLMError:
    """Classify any Gemini/LangChain exception into exactly one ErrorClass."""
    chain = _iter_exception_chain(exc)
    http_status = _extract_http_status(chain)
    error_status = _extract_error_status_token(chain)
    retry_after_s = _extract_retry_after(chain)
    combined_lower = " ".join(str(err).lower() for err in chain)

    if any(
        isinstance(err, (TimeoutError, asyncio.TimeoutError))
        or type(err).__name__.endswith("Timeout")
        or type(err).__name__ in ("TimeoutException", "ReadTimeout", "ConnectTimeout")
        for err in chain
    ):
        return ClassifiedLLMError(
            error_class=ErrorClass.TRANSIENT,
            http_status=http_status or 504,
            error_status=error_status if error_status != "UNKNOWN" else "DEADLINE_EXCEEDED",
            retry_after_s=retry_after_s,
        )

    if http_status == 401 or "unauthenticated" in combined_lower:
        return ClassifiedLLMError(
            error_class=ErrorClass.KEY_INVALID,
            http_status=401,
            error_status=error_status if error_status != "UNKNOWN" else "UNAUTHENTICATED",
        )

    if http_status == 400:
        if (
            "api_key_invalid" in combined_lower
            or "api key not valid" in combined_lower
            or "invalid api key" in combined_lower
            or "api key expired" in combined_lower
        ):
            return ClassifiedLLMError(
                error_class=ErrorClass.KEY_INVALID,
                http_status=400,
                error_status="API_KEY_INVALID",
            )
        if (
            "safety" in combined_lower
            or "recitation" in combined_lower
            or "prohibited_content" in combined_lower
            or "blocklist" in combined_lower
        ):
            return ClassifiedLLMError(
                error_class=ErrorClass.SAFETY,
                http_status=400,
                error_status="SAFETY",
            )
        return ClassifiedLLMError(
            error_class=ErrorClass.BAD_REQUEST,
            http_status=400,
            error_status=error_status if error_status != "UNKNOWN" else "INVALID_ARGUMENT",
        )

    if http_status == 403:
        if (
            "quota" in combined_lower
            or "resource_exhausted" in combined_lower
            or "billing" in combined_lower
            or "credit" in combined_lower
            or "prepayment" in combined_lower
        ):
            return ClassifiedLLMError(
                error_class=ErrorClass.QUOTA_EXHAUSTED,
                http_status=403,
                error_status=error_status if error_status != "UNKNOWN" else "RESOURCE_EXHAUSTED",
            )
        return ClassifiedLLMError(
            error_class=ErrorClass.KEY_INVALID,
            http_status=403,
            error_status=error_status if error_status != "UNKNOWN" else "PERMISSION_DENIED",
        )

    if (
        http_status == 404
        or error_status == "NOT_FOUND"
        or "model not found" in combined_lower
        or "is not found for api version" in combined_lower
        or "not supported for generatecontent" in combined_lower
        or "deprecated" in combined_lower
    ):
        return ClassifiedLLMError(
            error_class=ErrorClass.MODEL_UNAVAILABLE,
            http_status=http_status or 404,
            error_status="NOT_FOUND",
        )

    if http_status == 429 or error_status == "RESOURCE_EXHAUSTED":
        is_daily_or_billing = any(
            marker in combined_lower
            for marker in (
                "perday",
                "per_day",
                "per day",
                "daily",
                "billing",
                "credit",
                "prepayment",
                "free_tier",
                "limit: 0",
            )
        )
        is_per_minute = any(
            marker in combined_lower
            for marker in ("perminute", "per_minute", "per minute", "rpm", "tpm", "rate limit")
        )
        if is_per_minute and not is_daily_or_billing:
            return ClassifiedLLMError(
                error_class=ErrorClass.TRANSIENT,
                http_status=429,
                error_status="RESOURCE_EXHAUSTED",
                retry_after_s=retry_after_s,
            )
        return ClassifiedLLMError(
            error_class=ErrorClass.QUOTA_EXHAUSTED,
            http_status=429,
            error_status="RESOURCE_EXHAUSTED",
            retry_after_s=retry_after_s,
        )

    if (
        http_status in (500, 502, 503, 504)
        or "overloaded" in combined_lower
        or "unavailable" in combined_lower
        or "bad gateway" in combined_lower
    ):
        return ClassifiedLLMError(
            error_class=ErrorClass.TRANSIENT,
            http_status=http_status or 503,
            error_status=error_status if error_status != "UNKNOWN" else "UNAVAILABLE",
            retry_after_s=retry_after_s,
        )

    if (
        "safety" in combined_lower
        or "recitation" in combined_lower
        or "prohibited_content" in combined_lower
        or "blocklist" in combined_lower
    ):
        return ClassifiedLLMError(
            error_class=ErrorClass.SAFETY,
            http_status=http_status,
            error_status="SAFETY",
        )

    # unknown errors default to transient with a single retry, then AI_UNAVAILABLE
    return ClassifiedLLMError(
        error_class=ErrorClass.TRANSIENT,
        http_status=http_status,
        error_status=error_status,
        retry_after_s=retry_after_s,
        is_unknown=True,
    )


class LLMStateTracker:
    """Thread-safe tracker for provider-wide cooldown, per-model cooldown, and llm_state."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._lock = threading.Lock()
        self._llm_state: LLMState = LLMState.OK
        self._provider_cooldown_until: datetime | None = None
        self._model_failures: dict[str, int] = {}
        self._model_cooldowns: dict[str, datetime] = {}

    def _prune_expired_locked(self, now: datetime) -> None:
        expired = [m for m, until in self._model_cooldowns.items() if now >= until]
        for model_id in expired:
            del self._model_cooldowns[model_id]
            self._model_failures.pop(model_id, None)

        if self._provider_cooldown_until is not None and now >= self._provider_cooldown_until:
            self._provider_cooldown_until = None
            if self._llm_state in (LLMState.QUOTA_EXHAUSTED, LLMState.KEY_INVALID):
                self._llm_state = LLMState.DEGRADED if self._model_cooldowns else LLMState.OK

    def is_provider_cooling(self) -> bool:
        with self._lock:
            now = datetime.now(UTC)
            self._prune_expired_locked(now)
            return self._provider_cooldown_until is not None and now < self._provider_cooldown_until

    def is_model_cooling(self, model_id: str) -> bool:
        with self._lock:
            now = datetime.now(UTC)
            self._prune_expired_locked(now)
            until = self._model_cooldowns.get(model_id)
            return until is not None and now < until

    def record_success(self, model_id: str) -> None:
        with self._lock:
            now = datetime.now(UTC)
            self._prune_expired_locked(now)
            self._model_failures.pop(model_id, None)
            self._model_cooldowns.pop(model_id, None)
            if self._provider_cooldown_until is None:
                self._llm_state = LLMState.DEGRADED if self._model_cooldowns else LLMState.OK

    def record_failure(self, model_id: str, error_class: ErrorClass) -> None:
        with self._lock:
            now = datetime.now(UTC)
            self._prune_expired_locked(now)

            if error_class == ErrorClass.QUOTA_EXHAUSTED:
                self._llm_state = LLMState.QUOTA_EXHAUSTED
                self._provider_cooldown_until = now + timedelta(
                    seconds=self._settings.ai_provider_cooldown_s
                )
                return

            if error_class == ErrorClass.KEY_INVALID:
                self._llm_state = LLMState.KEY_INVALID
                self._provider_cooldown_until = now + timedelta(
                    seconds=self._settings.ai_provider_cooldown_s
                )
                return

            if error_class in (ErrorClass.BAD_REQUEST, ErrorClass.SAFETY):
                # bad input or safety blocks do not alter provider availability state
                return

            if error_class == ErrorClass.MODEL_UNAVAILABLE:
                self._model_failures[model_id] = self._settings.ai_model_failure_threshold
                self._model_cooldowns[model_id] = now + timedelta(
                    seconds=self._settings.ai_model_cooldown_s
                )
                if self._provider_cooldown_until is None:
                    self._llm_state = LLMState.DEGRADED
                return

            # transient error: increment consecutive failure counter and trip model circuit breaker
            failures = self._model_failures.get(model_id, 0) + 1
            self._model_failures[model_id] = failures
            if failures >= self._settings.ai_model_failure_threshold:
                self._model_cooldowns[model_id] = now + timedelta(
                    seconds=self._settings.ai_model_cooldown_s
                )
            if self._provider_cooldown_until is None:
                self._llm_state = LLMState.DEGRADED

    def snapshot(self) -> LLMStateResponse:
        with self._lock:
            now = datetime.now(UTC)
            self._prune_expired_locked(now)
            in_cooldown = (
                self._provider_cooldown_until is not None and now < self._provider_cooldown_until
            )
            return LLMStateResponse(
                llm_configured=self._settings.llm_configured,
                fake_mode=self._settings.ai_fake_llm,
                llm_state=self._llm_state.value,
                cooldown_until=self._provider_cooldown_until if in_cooldown else None,
                in_cooldown=in_cooldown,
                models_cooling=sorted(self._model_cooldowns.keys()),
            )


def _extract_usage(msg: BaseMessage | None) -> TokenUsage:
    if msg is None:
        return TokenUsage()
    usage_meta = getattr(msg, "usage_metadata", None)
    if isinstance(usage_meta, dict):
        prompt_t = int(usage_meta.get("input_tokens", 0) or 0)
        completion_t = int(usage_meta.get("output_tokens", 0) or 0)
        total_t = int(usage_meta.get("total_tokens", prompt_t + completion_t) or 0)
        return TokenUsage(
            prompt_tokens=prompt_t,
            completion_tokens=completion_t,
            total_tokens=total_t,
        )
    return TokenUsage()


def _extract_text_content(content: object) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for block in content:
            if isinstance(block, str):
                parts.append(block)
            elif isinstance(block, dict) and block.get("type", "text") == "text":
                text_val = block.get("text")
                if isinstance(text_val, str) and text_val:
                    parts.append(text_val)
        return "".join(parts)
    return ""


def _backoff_with_jitter(attempt: int, retry_after_s: float | None, remaining_s: float) -> float:
    if retry_after_s is not None and retry_after_s > 0:
        delay = retry_after_s
    else:
        base = min(2.0 * (2**attempt), 8.0)
        delay = base * random.uniform(0.5, 1.0)
    return max(0.0, min(delay, max(0.0, remaining_s - 0.1)))


_STUB_FIELD_VALUES: dict[str, object] = {
    "reply": "OK",
    "full_name": "Stub Candidate",
    "email": "candidate@example.com",
    "phone": "+62 812-0000-0000",
    "location": "Jakarta, Indonesia",
    "headline": "Software Engineer",
    "summary": "Experienced software engineer specializing in backend and web systems.",
    "years_experience": 3.0,
    "linkedin_url": "https://www.linkedin.com/in/stub-candidate",
    "github_url": "https://github.com/stub-candidate",
    "portfolio_url": "https://example.com",
    "start_year": "2018",
    "end_year": "2022",
    "start": "2022-01",
    "end": "Present",
    "overall": 0.85,
}


def _unwrap_optional(annotation: object) -> object:
    origin = get_origin(annotation)
    if origin in (types.UnionType, Union):
        non_none = [arg for arg in get_args(annotation) if arg is not type(None)]
        if non_none:
            return non_none[0]
    return annotation


def _fake_value_for_annotation(annotation: object, field_name: str) -> object:
    if field_name in _STUB_FIELD_VALUES:
        return _STUB_FIELD_VALUES[field_name]
    unwrapped = _unwrap_optional(annotation)
    if isinstance(unwrapped, type) and issubclass(unwrapped, Enum):
        first_member = next(iter(unwrapped), None)
        return first_member.value if first_member is not None else None
    if isinstance(unwrapped, type) and issubclass(unwrapped, BaseModel):
        return _build_fake_structured(unwrapped)
    if unwrapped is str:
        return f"stub_{field_name}"
    if unwrapped is int:
        return 1
    if unwrapped is float:
        return 0.5
    if unwrapped is bool:
        return True
    origin = get_origin(unwrapped)
    if origin is Literal:
        lit_args = get_args(unwrapped)
        return lit_args[0] if lit_args else None
    if origin is list:
        args = get_args(unwrapped)
        if args:
            elem_type = _unwrap_optional(args[0])
            if isinstance(elem_type, type) and issubclass(elem_type, BaseModel):
                return [_build_fake_structured(elem_type)]
            if elem_type is str:
                return [f"stub_{field_name}_1"]
        return []
    return None


def _build_fake_structured[SchemaT: BaseModel](schema: type[SchemaT]) -> SchemaT:
    values: dict[str, object] = {}
    for name, field_info in schema.model_fields.items():
        has_concrete_default = (
            field_info.default is not None
            and field_info.default is not PydanticUndefined
            and field_info.is_required() is False
        )
        if has_concrete_default and name not in _STUB_FIELD_VALUES:
            values[name] = field_info.default
        else:
            values[name] = _fake_value_for_annotation(field_info.annotation, name)
    return schema.model_validate(values)


def _deterministic_embedding(text: str, dim: int) -> list[float]:
    vec: list[float] = []
    seed = text.encode("utf-8")
    counter = 0
    while len(vec) < dim:
        digest = hashlib.sha256(seed + counter.to_bytes(4, "big")).digest()
        for idx in range(0, len(digest), 4):
            if len(vec) >= dim:
                break
            chunk = int.from_bytes(digest[idx : idx + 4], "big", signed=False)
            vec.append((chunk / 2147483647.5) - 1.0)
        counter += 1
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [v / norm for v in vec]


class GeminiService:
    """Reusable Gemini LLM client with fallback chain, state tracking, and dev stubs."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self.state = LLMStateTracker(settings)

    def _ordered_chat_models(self) -> list[str]:
        ordered: list[str] = []
        seen: set[str] = set()
        for candidate in [self._settings.gemini_model, *self._settings.fallback_models]:
            cleaned = candidate.strip()
            if cleaned and cleaned not in seen:
                seen.add(cleaned)
                ordered.append(cleaned)
        return ordered

    def _ordered_embedding_models(self) -> list[str]:
        target_dim = self._settings.ai_embedding_dim
        ordered: list[str] = []
        seen: set[str] = set()
        for candidate in [
            self._settings.gemini_embedding_model,
            *self._settings.embedding_fallback_models,
        ]:
            cleaned = candidate.strip()
            if not cleaned or cleaned in seen:
                continue
            fixed_dim = _FIXED_EMBEDDING_DIMS.get(cleaned)
            if fixed_dim is not None and fixed_dim != target_dim:
                # never fall back to an embedding model with a different vector dimension
                continue
            seen.add(cleaned)
            ordered.append(cleaned)
        return ordered

    def _build_chat_model(
        self,
        model_id: str,
        *,
        temperature: float,
        timeout_s: float,
        max_output_tokens: int,
        thinking_budget: int | None = None,
    ) -> ChatGoogleGenerativeAI:
        lower_id = model_id.lower()
        supports_thinking_budget = "flash" in lower_id and (
            "gemini-2.5" in lower_id or "gemini-3" in lower_id
        )
        if thinking_budget is not None and supports_thinking_budget:
            return ChatGoogleGenerativeAI(
                model=model_id,
                api_key=SecretStr(self._settings.gemini_api_key),
                temperature=temperature,
                max_output_tokens=max_output_tokens,
                timeout=timeout_s,
                max_retries=0,
                thinking_budget=thinking_budget,
            )
        return ChatGoogleGenerativeAI(
            model=model_id,
            api_key=SecretStr(self._settings.gemini_api_key),
            temperature=temperature,
            max_output_tokens=max_output_tokens,
            timeout=timeout_s,
            max_retries=0,
        )

    def _simulate_fake_failure(self, model_index: int) -> None:
        fail_mode: FakeFailMode = self._settings.ai_fake_llm_fail
        if fail_mode == "none":
            return
        if fail_mode == "primary" and model_index == 0:
            raise _SimulatedProviderError(
                status_code=503,
                error_status="UNAVAILABLE",
                detail="simulated primary transient failure",
            )
        if fail_mode == "all":
            raise _SimulatedProviderError(
                status_code=503,
                error_status="UNAVAILABLE",
                detail="simulated total transient failure",
            )
        if fail_mode == "quota":
            raise _SimulatedProviderError(
                status_code=429,
                error_status="RESOURCE_EXHAUSTED",
                detail="simulated quota exceeded daily limit",
            )
        if fail_mode == "key":
            raise _SimulatedProviderError(
                status_code=400,
                error_status="API_KEY_INVALID",
                detail="simulated api key not valid",
            )

    async def invoke_with_fallback(
        self,
        operation: Callable[[str, float, int], LLMResult[ResultT]],
    ) -> LLMResult[ResultT]:
        """Run a Gemini chat or structured call across the ordered fallback chain."""
        if not self._settings.ai_fake_llm and not self._settings.llm_configured:
            raise AIUnavailableError()

        if self.state.is_provider_cooling():
            logger.warning(
                "llm call skipped due to provider cooldown",
                extra={"event": "llm_cooldown_skip", "status": "unavailable"},
            )
            raise AIUnavailableError()

        models = self._ordered_chat_models()
        if not models:
            raise AIUnavailableError()

        deadline = time.monotonic() + self._settings.ai_llm_total_timeout_s

        for idx, model_id in enumerate(models):
            if self.state.is_model_cooling(model_id):
                continue

            max_retries = self._settings.ai_llm_max_retries
            attempt = 0
            while True:
                remaining_s = deadline - time.monotonic()
                if remaining_s <= 0.1:
                    logger.warning(
                        "llm total deadline exceeded",
                        extra={"event": "llm_deadline_exceeded", "status": "unavailable"},
                    )
                    raise AIUnavailableError()

                per_call_timeout = min(self._settings.ai_llm_per_model_timeout_s, remaining_s)
                started = time.monotonic()
                try:
                    if self._settings.ai_fake_llm:
                        self._simulate_fake_failure(idx)
                    result = await asyncio.wait_for(
                        asyncio.to_thread(operation, model_id, per_call_timeout, idx),
                        timeout=per_call_timeout + 0.5,
                    )
                    self.state.record_success(model_id)
                    duration_ms = int((time.monotonic() - started) * 1000)
                    logger.info(
                        "llm call succeeded",
                        extra={
                            "event": "llm_call",
                            "status": "ok",
                            "duration_ms": duration_ms,
                            "model_used": model_id,
                            "fallback_used": idx > 0,
                            "prompt_tokens": result.usage.prompt_tokens,
                            "completion_tokens": result.usage.completion_tokens,
                            "total_tokens": result.usage.total_tokens,
                        },
                    )
                    return LLMResult(
                        data=result.data,
                        usage=result.usage,
                        model_used=model_id,
                        fallback_used=idx > 0,
                    )
                except AIError:
                    raise
                except Exception as exc:
                    classified = classify_llm_error(exc)
                    duration_ms = int((time.monotonic() - started) * 1000)
                    logger.warning(
                        "llm call failed",
                        extra={
                            "event": "llm_error",
                            "status": "error",
                            "duration_ms": duration_ms,
                            "model_used": model_id,
                            "error_class": classified.error_class.value,
                            "http_status": classified.http_status,
                        },
                    )
                    self.state.record_failure(model_id, classified.error_class)

                    if classified.error_class == ErrorClass.QUOTA_EXHAUSTED:
                        raise AIQuotaExceededError() from exc
                    if classified.error_class == ErrorClass.KEY_INVALID:
                        raise AIUnavailableError() from exc
                    if classified.error_class in (ErrorClass.BAD_REQUEST, ErrorClass.SAFETY):
                        raise AIBadOutputError() from exc
                    if classified.error_class == ErrorClass.MODEL_UNAVAILABLE:
                        logger.error(
                            "configured model unavailable",
                            extra={
                                "event": "llm_model_misconfigured",
                                "model_used": model_id,
                                "error_class": classified.error_class.value,
                                "http_status": classified.http_status,
                            },
                        )
                        break

                    # unknown errors get at most a single retry before moving on
                    allowed_retries = 1 if classified.is_unknown else max_retries
                    if attempt < allowed_retries:
                        delay = _backoff_with_jitter(
                            attempt,
                            classified.retry_after_s,
                            deadline - time.monotonic(),
                        )
                        attempt += 1
                        if delay > 0:
                            await asyncio.sleep(delay)
                        continue
                    break

        raise AIUnavailableError()

    async def chat_text(
        self,
        prompt: str,
        *,
        system_prompt: str = "You are a helpful assistant.",
        temperature: float = 0.0,
        max_output_tokens: int | None = None,
    ) -> LLMResult[str]:
        """Execute a plain text chat prompt through invoke_with_fallback."""
        token_cap = max_output_tokens or self._settings.ai_max_output_tokens

        def _run(model_id: str, timeout_s: float, idx: int) -> LLMResult[str]:
            if self._settings.ai_fake_llm:
                return LLMResult(
                    data="OK",
                    usage=TokenUsage(prompt_tokens=4, completion_tokens=1, total_tokens=5),
                    model_used=model_id,
                    fallback_used=idx > 0,
                )
            llm = self._build_chat_model(
                model_id,
                temperature=temperature,
                timeout_s=timeout_s,
                max_output_tokens=token_cap,
                thinking_budget=0,
            )
            msg = llm.invoke(
                [
                    SystemMessage(content=system_prompt),
                    HumanMessage(content=prompt),
                ]
            )
            text = _extract_text_content(msg.content) or (
                msg.content if isinstance(msg.content, str) else str(msg.content)
            )
            return LLMResult(
                data=text.strip(),
                usage=_extract_usage(msg),
                model_used=model_id,
                fallback_used=idx > 0,
            )

        return await self.invoke_with_fallback(_run)

    async def structured(
        self,
        schema: type[SchemaT],
        prompt: str,
        *,
        system_prompt: str = _DEFAULT_ANTI_HALLUCINATION_SYSTEM,
        temperature: float = 0.0,
        inline_files: Sequence[InlineFile] | None = None,
        max_output_tokens: int | None = None,
    ) -> LLMResult[SchemaT]:
        """Execute a JSON-schema structured output call with anti-hallucination defaults."""
        token_cap = max_output_tokens or self._settings.ai_max_output_tokens

        def _run(model_id: str, timeout_s: float, idx: int) -> LLMResult[SchemaT]:
            if self._settings.ai_fake_llm:
                return LLMResult(
                    data=_build_fake_structured(schema),
                    usage=TokenUsage(prompt_tokens=8, completion_tokens=4, total_tokens=12),
                    model_used=model_id,
                    fallback_used=idx > 0,
                )

            llm = self._build_chat_model(
                model_id,
                temperature=temperature,
                timeout_s=timeout_s,
                max_output_tokens=token_cap,
                thinking_budget=128,
            )
            structured_llm = llm.with_structured_output(schema, include_raw=True)
            if inline_files:
                blocks: list[str | dict[str, object]] = [{"type": "text", "text": prompt}]
                for item in inline_files:
                    blocks.append(
                        {
                            "type": "media",
                            "data": base64.b64encode(item.data).decode("ascii"),
                            "mime_type": item.mime_type,
                        }
                    )
                human_msg = HumanMessage(content=blocks)
            else:
                human_msg = HumanMessage(content=prompt)

            parsed: object = None
            raw_msg: object = None
            # bad JSON / schema parse failure gets one retry before raising AI_BAD_OUTPUT
            for parse_attempt in range(2):
                raw_result = cast(
                    dict[str, object],
                    structured_llm.invoke([SystemMessage(content=system_prompt), human_msg]),
                )
                parsed = raw_result.get("parsed")
                raw_msg = raw_result.get("raw")
                if isinstance(parsed, schema):
                    break
                if parse_attempt == 0:
                    logger.warning(
                        "structured output parse failed; retrying once",
                        extra={
                            "event": "llm_parse_retry",
                            "model_used": model_id,
                            "status": "retry",
                        },
                    )
            if not isinstance(parsed, schema):
                raise AIBadOutputError()
            usage = _extract_usage(raw_msg if isinstance(raw_msg, AIMessage) else None)
            return LLMResult(
                data=parsed,
                usage=usage,
                model_used=model_id,
                fallback_used=idx > 0,
            )

        return await self.invoke_with_fallback(_run)

    async def select_tool_calls(
        self,
        messages: Sequence[BaseMessage],
        tools: Sequence[BaseTool],
        *,
        max_calls: int,
        fake_calls: Sequence[ToolCallRequest] = (),
        max_output_tokens: int | None = None,
    ) -> LLMResult[list[ToolCallRequest]]:
        """Ask the model which bound tools to call; never executes them itself."""
        token_cap = max_output_tokens or self._settings.ai_max_output_tokens

        def _run(model_id: str, timeout_s: float, idx: int) -> LLMResult[list[ToolCallRequest]]:
            if self._settings.ai_fake_llm:
                return LLMResult(
                    data=list(fake_calls)[:max_calls],
                    usage=TokenUsage(prompt_tokens=8, completion_tokens=4, total_tokens=12),
                    model_used=model_id,
                    fallback_used=idx > 0,
                )
            llm = self._build_chat_model(
                model_id,
                temperature=0.0,
                timeout_s=timeout_s,
                max_output_tokens=token_cap,
                thinking_budget=0,
            )
            msg = llm.bind_tools(list(tools)).invoke(list(messages))
            calls: list[ToolCallRequest] = []
            if isinstance(msg, AIMessage):
                for call in msg.tool_calls:
                    name = call.get("name")
                    args = call.get("args")
                    if isinstance(name, str) and isinstance(args, dict):
                        calls.append(ToolCallRequest(name=name, args=dict(args)))
            return LLMResult(
                data=calls[:max_calls],
                usage=_extract_usage(msg),
                model_used=model_id,
                fallback_used=idx > 0,
            )

        return await self.invoke_with_fallback(_run)

    async def stream_chat(
        self,
        messages: Sequence[BaseMessage],
        *,
        temperature: float = 0.0,
        max_output_tokens: int | None = None,
    ) -> AsyncIterator[StreamEvent]:
        """Stream chat tokens; falls back only before the first token is emitted."""
        if not self._settings.ai_fake_llm and not self._settings.llm_configured:
            yield StreamError(code="AI_UNAVAILABLE", message="AI service is currently unavailable")
            return

        if self.state.is_provider_cooling():
            yield StreamError(code="AI_UNAVAILABLE", message="AI service is currently unavailable")
            return

        models = self._ordered_chat_models()
        if not models:
            yield StreamError(code="AI_UNAVAILABLE", message="AI service is currently unavailable")
            return

        token_cap = max_output_tokens or self._settings.ai_max_output_tokens
        deadline = time.monotonic() + self._settings.ai_llm_total_timeout_s

        for idx, model_id in enumerate(models):
            if self.state.is_model_cooling(model_id):
                continue

            max_retries = self._settings.ai_llm_max_retries
            attempt = 0
            while True:
                remaining_s = deadline - time.monotonic()
                if remaining_s <= 0.1:
                    yield StreamError(
                        code="AI_UNAVAILABLE",
                        message="AI service is currently unavailable",
                    )
                    return

                emitted_any = False
                prompt_tokens = 0
                completion_tokens = 0
                total_tokens = 0
                try:
                    if self._settings.ai_fake_llm:
                        self._simulate_fake_failure(idx)
                        for piece in ("OK",):
                            emitted_any = True
                            yield StreamToken(text=piece)
                        self.state.record_success(model_id)
                        yield StreamDone(
                            usage=TokenUsage(prompt_tokens=4, completion_tokens=1, total_tokens=5),
                            model_used=model_id,
                            fallback_used=idx > 0,
                        )
                        return

                    llm = self._build_chat_model(
                        model_id,
                        temperature=temperature,
                        timeout_s=min(self._settings.ai_llm_per_model_timeout_s, remaining_s),
                        max_output_tokens=token_cap,
                        thinking_budget=0,
                    )
                    async for chunk in llm.astream(list(messages)):
                        if time.monotonic() > deadline:
                            raise TimeoutError("stream deadline exceeded")
                        chunk_usage = _extract_usage(chunk)
                        prompt_tokens += chunk_usage.prompt_tokens
                        completion_tokens += chunk_usage.completion_tokens
                        total_tokens += chunk_usage.total_tokens
                        chunk_text = _extract_text_content(chunk.content)
                        if chunk_text:
                            emitted_any = True
                            yield StreamToken(text=chunk_text)

                    self.state.record_success(model_id)
                    yield StreamDone(
                        usage=TokenUsage(
                            prompt_tokens=prompt_tokens,
                            completion_tokens=completion_tokens,
                            total_tokens=total_tokens or (prompt_tokens + completion_tokens),
                        ),
                        model_used=model_id,
                        fallback_used=idx > 0,
                    )
                    return
                except Exception as exc:
                    classified = classify_llm_error(exc)
                    logger.warning(
                        "llm stream failed",
                        extra={
                            "event": "llm_stream_error",
                            "status": "error",
                            "model_used": model_id,
                            "error_class": classified.error_class.value,
                            "http_status": classified.http_status,
                        },
                    )
                    self.state.record_failure(model_id, classified.error_class)

                    # never switch models once tokens have already been streamed
                    if emitted_any:
                        yield StreamError(
                            code="AI_UNAVAILABLE",
                            message="AI service is currently unavailable",
                        )
                        return

                    if classified.error_class in (
                        ErrorClass.QUOTA_EXHAUSTED,
                        ErrorClass.KEY_INVALID,
                    ):
                        yield StreamError(
                            code="AI_UNAVAILABLE",
                            message="AI service is currently unavailable",
                        )
                        return

                    if classified.error_class in (ErrorClass.BAD_REQUEST, ErrorClass.SAFETY):
                        yield StreamError(
                            code="AI_BAD_OUTPUT",
                            message="Unable to generate a valid response",
                        )
                        return

                    if classified.error_class == ErrorClass.MODEL_UNAVAILABLE:
                        break

                    allowed_retries = 1 if classified.is_unknown else max_retries
                    if attempt < allowed_retries:
                        delay = _backoff_with_jitter(
                            attempt,
                            classified.retry_after_s,
                            deadline - time.monotonic(),
                        )
                        attempt += 1
                        if delay > 0:
                            await asyncio.sleep(delay)
                        continue
                    break

        yield StreamError(code="AI_UNAVAILABLE", message="AI service is currently unavailable")

    async def embed_texts(
        self,
        texts: Sequence[str],
        *,
        task_type: str = "RETRIEVAL_DOCUMENT",
    ) -> list[list[float]]:
        """Embed texts with retry/backoff; skips fallback models of different dimension."""
        if not texts:
            return []

        if self.state.is_provider_cooling():
            raise AIUnavailableError()

        if not self._settings.ai_fake_llm and not self._settings.llm_configured:
            raise AIUnavailableError(
                "Gemini API key is required for embeddings (set GEMINI_API_KEY or AI_FAKE_LLM=true)"
            )

        models = self._ordered_embedding_models()
        if not models:
            raise AIUnavailableError()

        target_dim = self._settings.ai_embedding_dim
        deadline = time.monotonic() + self._settings.ai_llm_total_timeout_s

        for idx, model_id in enumerate(models):
            if self.state.is_model_cooling(model_id):
                continue

            max_retries = self._settings.ai_llm_max_retries
            attempt = 0
            while True:
                remaining_s = deadline - time.monotonic()
                if remaining_s <= 0.1:
                    raise AIUnavailableError()

                per_call_timeout = min(self._settings.ai_llm_per_model_timeout_s, remaining_s)
                try:
                    if self._settings.ai_fake_llm:
                        if self._settings.ai_fake_llm_fail != "primary" or len(models) > 1:
                            self._simulate_fake_failure(idx)
                        self.state.record_success(model_id)
                        return [_deterministic_embedding(text, target_dim) for text in texts]

                    embeddings_client = GoogleGenerativeAIEmbeddings(
                        model=model_id,
                        api_key=SecretStr(self._settings.gemini_api_key),
                        output_dimensionality=target_dim,
                        task_type=task_type,
                    )
                    raw_vectors = await asyncio.wait_for(
                        asyncio.to_thread(
                            embeddings_client.embed_documents,
                            list(texts),
                            task_type=task_type,
                            output_dimensionality=target_dim,
                        ),
                        timeout=per_call_timeout,
                    )
                    typed_vectors: list[list[float]] = [
                        [float(x) for x in vec] for vec in raw_vectors
                    ]
                    if len(typed_vectors) != len(texts) or any(
                        len(vec) != target_dim for vec in typed_vectors
                    ):
                        raise AIUnavailableError(
                            f"Embedding vector dimension mismatch (expected {target_dim})"
                        )
                    self.state.record_success(model_id)
                    return typed_vectors
                except AIError:
                    raise
                except Exception as exc:
                    classified = classify_llm_error(exc)
                    logger.warning(
                        "llm embedding failed",
                        extra={
                            "event": "llm_embed_error",
                            "status": "error",
                            "model_used": model_id,
                            "error_class": classified.error_class.value,
                            "http_status": classified.http_status,
                        },
                    )
                    self.state.record_failure(model_id, classified.error_class)
                    if classified.error_class == ErrorClass.QUOTA_EXHAUSTED:
                        raise AIQuotaExceededError() from exc
                    if classified.error_class == ErrorClass.KEY_INVALID:
                        raise AIUnavailableError() from exc
                    if classified.error_class in (ErrorClass.BAD_REQUEST, ErrorClass.SAFETY):
                        raise AIBadOutputError() from exc
                    if classified.error_class == ErrorClass.MODEL_UNAVAILABLE:
                        break

                    allowed_retries = 1 if classified.is_unknown else max_retries
                    if attempt < allowed_retries:
                        delay = _backoff_with_jitter(
                            attempt,
                            classified.retry_after_s,
                            deadline - time.monotonic(),
                        )
                        attempt += 1
                        if delay > 0:
                            await asyncio.sleep(delay)
                        continue
                    break

        raise AIUnavailableError()

    async def embed_query(self, text: str) -> list[float]:
        """Embed a single retrieval query using RETRIEVAL_QUERY task type."""
        vectors = await self.embed_texts([text], task_type="RETRIEVAL_QUERY")
        if not vectors:
            raise AIUnavailableError()
        return vectors[0]


@lru_cache(maxsize=1)
def get_gemini_service() -> GeminiService:
    """Return singleton GeminiService instance."""
    return GeminiService(get_settings())
