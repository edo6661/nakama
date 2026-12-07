"""FastAPI entrypoint for the Nakama HRIS internal AI sidecar."""

import logging
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.llm import AIError
from app.logging_config import configure_logging, request_id_ctx
from app.rag.ingest import ingest_knowledge
from app.routes import chat_router, cv_router, health_router, rag_router
from app.schemas.common import ServiceErrorDetail, ServiceErrorResponse

logger = logging.getLogger("ai_service.http")


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    configure_logging(settings.log_level)
    settings.validate_startup_safety()
    if settings.ai_fake_llm:
        logger.warning(
            "AI_FAKE_LLM=true is active (dev/test deterministic stubs enabled)",
            extra={"event": "startup_fake_llm", "status": "warning"},
        )
    logger.info(
        "ai-service started",
        extra={
            "event": "startup",
            "status": "ok" if settings.llm_configured else "unconfigured",
        },
    )
    if settings.ai_auto_ingest:
        try:
            stats = await ingest_knowledge(settings)
            logger.info(
                "auto-ingest completed",
                extra={
                    "event": "startup_auto_ingest",
                    "status": "ok",
                    "embedded": stats.embedded,
                    "skipped": stats.skipped_unchanged,
                    "deleted": stats.deleted,
                },
            )
        except Exception as exc:
            logger.warning(
                "auto-ingest skipped due to error",
                extra={
                    "event": "startup_auto_ingest",
                    "status": "error",
                    "error_class": type(exc).__name__,
                },
            )
    yield


app = FastAPI(
    title="Nakama HRIS AI Service",
    version="0.1.0",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
    lifespan=lifespan,
)


@app.middleware("http")
async def request_context_middleware(
    request: Request,
    call_next: Callable[[Request], Awaitable[Response]],
) -> Response:
    req_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
    token = request_id_ctx.set(req_id)
    started = time.monotonic()
    status_code = 500
    try:
        response = await call_next(request)
        status_code = response.status_code
        response.headers["X-Request-ID"] = req_id
        return response
    finally:
        duration_ms = int((time.monotonic() - started) * 1000)
        logger.info(
            "request completed",
            extra={
                "event": "http_request",
                "http_status": status_code,
                "duration_ms": duration_ms,
                "status": "ok" if status_code < 400 else "error",
            },
        )
        request_id_ctx.reset(token)


@app.exception_handler(AIError)
async def ai_error_handler(_: Request, exc: AIError) -> JSONResponse:
    body = ServiceErrorResponse(
        error=ServiceErrorDetail(code=exc.code, message=exc.message)
    )
    return JSONResponse(status_code=exc.status_code, content=body.model_dump())


@app.exception_handler(HTTPException)
async def http_error_handler(_: Request, exc: HTTPException) -> JSONResponse:
    if isinstance(exc.detail, dict):
        code = str(exc.detail.get("code", "HTTP_ERROR"))
        message = str(exc.detail.get("message", "Request failed"))
    else:
        code = "UNAUTHORIZED" if exc.status_code == 401 else "HTTP_ERROR"
        message = str(exc.detail)
    body = ServiceErrorResponse(error=ServiceErrorDetail(code=code, message=message))
    return JSONResponse(status_code=exc.status_code, content=body.model_dump())


@app.exception_handler(Exception)
async def unhandled_error_handler(_: Request, exc: Exception) -> JSONResponse:
    # never leak stack traces or raw exception messages over HTTP
    logger.error(
        "unhandled exception",
        extra={
            "event": "unhandled_error",
            "status": "error",
            "error_class": type(exc).__name__,
            "http_status": 500,
        },
    )
    body = ServiceErrorResponse(
        error=ServiceErrorDetail(
            code="AI_UNAVAILABLE",
            message="AI service is currently unavailable",
        )
    )
    return JSONResponse(status_code=503, content=body.model_dump())


app.include_router(health_router)
app.include_router(cv_router)
app.include_router(rag_router)
app.include_router(chat_router)
