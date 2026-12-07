"""Shared Pydantic schemas for internal ai-service endpoints."""

from datetime import datetime

from pydantic import BaseModel, Field


class TokenUsage(BaseModel):
    """Token accounting returned by LLM calls without any prompt/answer content."""

    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0


class HealthResponse(BaseModel):
    """Unauthenticated liveness check response."""

    status: str = "ok"
    llm_configured: bool


class PingRequest(BaseModel):
    """Optional minimal prompt for internal LLM smoke probe."""

    prompt: str = Field(default="Reply with OK.", min_length=1, max_length=500)


class PingResponse(BaseModel):
    """Response from internal Gemini ping probe."""

    reply: str
    model_used: str
    fallback_used: bool
    usage: TokenUsage


class LLMStateResponse(BaseModel):
    """Internal LLM availability state consumed by Go status endpoints."""

    llm_configured: bool
    fake_mode: bool
    llm_state: str
    cooldown_until: datetime | None = None
    in_cooldown: bool = False
    models_cooling: list[str] = Field(default_factory=list)


class ServiceErrorDetail(BaseModel):
    """Typed error detail returned on 4xx/5xx responses."""

    code: str
    message: str


class ServiceErrorResponse(BaseModel):
    """Error envelope returned by ai-service."""

    error: ServiceErrorDetail
