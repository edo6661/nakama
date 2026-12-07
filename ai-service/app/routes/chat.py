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
from app.tools import OwnDataApiClient, ToolRequestBlockedError, normalize_bearer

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


def _build_tool_client(
    payload: ChatRequest,
    settings: Settings,
    x_user_authorization: str | None,
) -> OwnDataApiClient | None:
    # tools exist only in auth mode, with the caller's own token, against the configured api
    if payload.mode != "auth" or not settings.ai_tool_api_base_url.strip():
        return None
    bearer = normalize_bearer(x_user_authorization)
    if bearer is None:
        return None
    try:
        return OwnDataApiClient(
            base_url=settings.ai_tool_api_base_url,
            bearer=bearer,
            timeout_s=settings.ai_tool_timeout_s,
            max_response_bytes=settings.ai_tool_max_response_bytes,
        )
    except ToolRequestBlockedError:
        return None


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
    x_user_authorization: Annotated[str | None, Header(alias="X-User-Authorization")] = None,
) -> ChatResponse:
    """Run the guarded LangGraph chatbot synchronously and return the full response."""
    merged = _merge_request_context(payload, x_user_roles=x_user_roles, x_user_lang=x_user_lang)
    tool_client = _build_tool_client(merged, settings, x_user_authorization)
    return await run_chat_graph(
        merged, settings=settings, service=service, tool_client=tool_client
    )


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
    x_user_authorization: Annotated[str | None, Header(alias="X-User-Authorization")] = None,
) -> StreamingResponse:
    """Stream guarded LangGraph chatbot output as SSE events (token, sources, done, error)."""
    merged = _merge_request_context(payload, x_user_roles=x_user_roles, x_user_lang=x_user_lang)
    initial_state = prepare_chat_request(merged, settings)
    tool_client = _build_tool_client(merged, settings, x_user_authorization)

    async def _event_stream() -> AsyncIterator[str]:
        async for frame in stream_chat_graph(
            initial_state,
            settings=settings,
            service=service,
            is_disconnected=request.is_disconnected,
            tool_client=tool_client,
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
