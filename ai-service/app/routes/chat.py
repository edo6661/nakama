"""Internal chatbot routes (/v1/chat and /v1/chat/stream)."""

from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Request
from fastapi.responses import StreamingResponse

from app.config import Settings, get_settings
from app.deps import verify_service_secret
from app.graph.chat_graph import (
    prepare_chat_request,
    run_chat_graph,
    stream_chat_graph,
)
from app.llm import GeminiService, get_gemini_service
from app.schemas.chat import ChatRequest, ChatResponse

router = APIRouter(prefix="/v1", tags=["chat"])


def _merge_request_context(
    payload: ChatRequest,
    *,
    x_user_roles: str | None,
    x_user_lang: str | None,
) -> ChatRequest:
    lang = payload.lang or x_user_lang
    roles: list[str] = []
    if payload.mode == "auth":
        seen: set[str] = set()
        raw_roles = list(payload.roles)
        if x_user_roles:
            raw_roles.extend(part.strip() for part in x_user_roles.split(","))
        for role in raw_roles:
            cleaned = role.strip()
            if cleaned and cleaned not in seen:
                seen.add(cleaned)
                roles.append(cleaned)
    return ChatRequest(
        messages=payload.messages,
        mode=payload.mode,
        lang=lang,
        roles=roles,
    )


@router.post(
    "/chat",
    response_model=ChatResponse,
    dependencies=[Depends(verify_service_secret)],
)
async def chat_non_stream(
    payload: ChatRequest,
    settings: Annotated[Settings, Depends(get_settings)],
    service: Annotated[GeminiService, Depends(get_gemini_service)],
    x_user_roles: Annotated[str | None, Header(alias="X-User-Roles")] = None,
    x_user_lang: Annotated[str | None, Header(alias="X-User-Lang")] = None,
) -> ChatResponse:
    """Run the guarded LangGraph chatbot synchronously and return the full response."""
    merged = _merge_request_context(payload, x_user_roles=x_user_roles, x_user_lang=x_user_lang)
    return await run_chat_graph(merged, settings=settings, service=service)


@router.post(
    "/chat/stream",
    dependencies=[Depends(verify_service_secret)],
)
async def chat_stream(
    request: Request,
    payload: ChatRequest,
    settings: Annotated[Settings, Depends(get_settings)],
    service: Annotated[GeminiService, Depends(get_gemini_service)],
    x_user_roles: Annotated[str | None, Header(alias="X-User-Roles")] = None,
    x_user_lang: Annotated[str | None, Header(alias="X-User-Lang")] = None,
) -> StreamingResponse:
    """Stream guarded LangGraph chatbot output as SSE events (token, sources, done, error)."""
    merged = _merge_request_context(payload, x_user_roles=x_user_roles, x_user_lang=x_user_lang)
    initial_state = prepare_chat_request(merged, settings)

    async def _event_stream() -> AsyncIterator[str]:
        async for frame in stream_chat_graph(
            initial_state,
            settings=settings,
            service=service,
            is_disconnected=request.is_disconnected,
        ):
            yield frame

    return StreamingResponse(
        _event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
