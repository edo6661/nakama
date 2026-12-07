"""PII-free structured JSON logging configuration."""

import json
import logging
from contextvars import ContextVar
from datetime import UTC, datetime

request_id_ctx: ContextVar[str] = ContextVar("request_id", default="")

_RESERVED_EXTRA_KEYS: tuple[str, ...] = (
    "event",
    "status",
    "http_status",
    "duration_ms",
    "error_class",
    "model_used",
    "fallback_used",
    "prompt_tokens",
    "completion_tokens",
    "total_tokens",
    "file_type",
    "file_bytes",
    "page_count",
    "text_chars",
    "text_extracted",
    "text_truncated",
    "mode",
    "intent",
    "retrieved_count",
    "outcome",
    "tool",
    "tool_calls",
)


class JsonLogFormatter(logging.Formatter):
    """Emit single-line JSON logs containing metadata only (never user content or secrets)."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, object] = {
            "timestamp": datetime.now(UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        req_id = request_id_ctx.get()
        if req_id:
            payload["request_id"] = req_id

        for key in _RESERVED_EXTRA_KEYS:
            value = getattr(record, key, None)
            if value is not None:
                payload[key] = value

        return json.dumps(payload, separators=(",", ":"))


def configure_logging(level_name: str) -> None:
    """Configure root logger for structured JSON output without leaking PII."""
    level = getattr(logging, level_name.strip().upper(), logging.INFO)
    handler = logging.StreamHandler()
    handler.setFormatter(JsonLogFormatter())

    root = logging.getLogger()
    root.handlers.clear()
    root.addHandler(handler)
    root.setLevel(level)

    # suppress noisy third-party loggers that might dump request details at debug
    for noisy in ("uvicorn.access", "httpx", "httpcore"):
        logging.getLogger(noisy).setLevel(max(level, logging.WARNING))
