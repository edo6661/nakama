"""Health, state, and internal Gemini ping routes."""

from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.config import Settings, get_settings
from app.deps import verify_service_secret
from app.llm import GeminiService, get_gemini_service
from app.schemas.common import HealthResponse, LLMStateResponse, PingRequest, PingResponse

router = APIRouter()


class _PingOutput(BaseModel):
    reply: str = Field(description="Short acknowledgement token")


@router.get("/health", response_model=HealthResponse, tags=["health"])
async def health(
    settings: Annotated[Settings, Depends(get_settings)],
) -> HealthResponse:
    """Unauthenticated liveness probe reporting whether a Gemini API key is configured."""
    return HealthResponse(status="ok", llm_configured=settings.llm_configured)


@router.get(
    "/v1/state",
    response_model=LLMStateResponse,
    dependencies=[Depends(verify_service_secret)],
    tags=["internal"],
)
async def llm_state(
    service: Annotated[GeminiService, Depends(get_gemini_service)],
) -> LLMStateResponse:
    """Return current LLM availability state for Go public and Super Admin status routes."""
    return service.state.snapshot()


@router.post(
    "/v1/ping",
    response_model=PingResponse,
    dependencies=[Depends(verify_service_secret)],
    tags=["internal"],
)
async def ping_llm(
    settings: Annotated[Settings, Depends(get_settings)],
    service: Annotated[GeminiService, Depends(get_gemini_service)],
    payload: PingRequest | None = None,
) -> PingResponse:
    """Run one minimal structured Gemini call to verify model connectivity and fallback."""
    prompt_text = payload.prompt if payload is not None else "Reply with OK."
    capped_prompt = prompt_text[: settings.ai_max_input_chars]
    result = await service.structured(
        _PingOutput,
        capped_prompt,
        system_prompt="Reply briefly according to the JSON schema.",
        temperature=0.0,
        max_output_tokens=min(512, settings.ai_max_output_tokens),
    )
    return PingResponse(
        reply=result.data.reply,
        model_used=result.model_used,
        fallback_used=result.fallback_used,
        usage=result.usage,
    )
