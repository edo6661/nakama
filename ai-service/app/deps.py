"""FastAPI dependencies including constant-time shared-secret authentication."""

import hmac

from fastapi import Header, HTTPException, status

from app.config import Settings, get_settings


def verify_service_secret(
    x_ai_service_secret: str | None = Header(default=None, alias="X-AI-Service-Secret"),
) -> None:
    """Validate internal gateway secret using constant-time comparison."""
    settings: Settings = get_settings()
    expected = settings.ai_service_secret.strip()
    if not expected:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHORIZED", "message": "Service secret not configured"},
        )

    provided = (x_ai_service_secret or "").strip()
    if not provided or not hmac.compare_digest(
        provided.encode("utf-8"),
        expected.encode("utf-8"),
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHORIZED", "message": "Invalid service secret"},
        )
