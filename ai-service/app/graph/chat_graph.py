"""LangGraph StateGraph chatbot flow with guarded RAG for public and auth modes."""

from __future__ import annotations

import asyncio
import json
import logging
import time
from collections.abc import AsyncIterator, Awaitable, Callable, Sequence
from datetime import UTC, datetime
from typing import Literal, TypedDict, cast

from langchain_core.messages import HumanMessage, SystemMessage
from langgraph.graph import END, START, StateGraph
from langgraph.graph.state import CompiledStateGraph
from pydantic import BaseModel, Field

from app.config import Settings
from app.graph.constants import (
    GUARDRAIL_FALLBACK_COPY,
    NO_CONTEXT_COPY,
    PUBLIC_ALLOWED_INTENTS,
    REFUSAL_COPY,
    SMALLTALK_COPY,
    TOOL_STATUS_COPY,
    check_output_safety,
    detect_language,
    fake_own_data_intent,
    has_obvious_injection,
    normalize_lang_hint,
    sanitize_user_text,
)
from app.graph.prompts import (
    CLASSIFIER_SYSTEM_PROMPT,
    GROUNDED_CHECK_SYSTEM_PROMPT,
    TOOL_SELECTION_SYSTEM_PROMPT,
    build_classifier_prompt,
    build_generation_system_prompt,
    build_generation_user_prompt,
    build_grounded_check_prompt,
    build_tool_answer_system_prompt,
    build_tool_answer_user_prompt,
    build_tool_selection_prompt,
)
from app.llm import (
    AIBadOutputError,
    AIError,
    AIUnavailableError,
    GeminiService,
    StreamDone,
    StreamError,
    StreamToken,
    ToolCallRequest,
)
from app.rag.chunking import Audience
from app.rag.retriever import RetrievedChunk, retrieve
from app.schemas.chat import (
    ChatFlags,
    ChatIntent,
    ChatLanguage,
    ChatMessageInput,
    ChatMode,
    ChatRequest,
    ChatResponse,
    ChatSource,
    ChatToolUse,
)
from app.schemas.common import TokenUsage
from app.tools import (
    MAX_TOOL_CALLS_PER_TURN,
    OwnDataApiClient,
    ToolResult,
    build_langchain_tools,
    execute_tool_call,
    fake_tool_selection,
    unique_calls,
)
from app.tools.projections import WIB

logger = logging.getLogger("ai_service.chat")


class _ClassificationOutput(BaseModel):
    intent: ChatIntent
    language: ChatLanguage
    english_query: str = Field(default="")


class _GroundedOutput(BaseModel):
    grounded: bool = Field(description="True only if answer is supported by context")


class ChatGraphState(TypedDict):
    """Explicit typed state flowing through the LangGraph chatbot."""

    mode: ChatMode
    lang_hint: ChatLanguage
    roles: list[str]
    raw_messages: list[ChatMessageInput]
    history: list[ChatMessageInput]
    latest_message: str
    intent: ChatIntent
    refusal_reason: str
    language: ChatLanguage
    retrieval_query: str
    retrieved: list[RetrievedChunk]
    answer: str
    sources: list[ChatSource]
    prompt_tokens: int
    completion_tokens: int
    total_tokens: int
    model_used: str
    fallback_used: bool
    refused: bool
    smalltalk: bool
    insufficient_context: bool
    guardrail_triggered: bool
    llm_called: bool
    tool_results: list[ToolResult]
    tool_selection_empty: bool


def _validate_and_prepare_state(request: ChatRequest, settings: Settings) -> ChatGraphState:
    if not request.messages:
        raise AIError("VALIDATION_ERROR", "At least one message is required", 422)

    latest_raw = request.messages[-1]
    if latest_raw.role != "user":
        raise AIError("VALIDATION_ERROR", "Latest message must have role 'user'", 422)

    if len(latest_raw.content.strip()) > settings.ai_max_input_chars:
        raise AIError("AI_INPUT_TOO_LARGE", "Message exceeds maximum character limit", 413)

    sanitized_messages: list[ChatMessageInput] = []
    for msg in request.messages:
        if len(msg.content.strip()) > settings.ai_max_input_chars:
            raise AIError("AI_INPUT_TOO_LARGE", "Message exceeds maximum character limit", 413)
        cleaned = sanitize_user_text(msg.content)
        if not cleaned:
            raise AIError("VALIDATION_ERROR", "Message content cannot be empty", 422)
        sanitized_messages.append(ChatMessageInput(role=msg.role, content=cleaned))

    max_hist = settings.ai_max_history_messages
    prior = sanitized_messages[:-1]
    capped_history = prior[-max_hist:] if max_hist > 0 else []

    lang_hint = normalize_lang_hint(request.lang)
    safe_roles = (
        [sanitize_user_text(r) for r in request.roles if sanitize_user_text(r)]
        if request.mode == "auth"
        else []
    )

    return ChatGraphState(
        mode=request.mode,
        lang_hint=lang_hint,
        roles=safe_roles,
        raw_messages=sanitized_messages,
        history=capped_history,
        latest_message=sanitized_messages[-1].content,
        intent=ChatIntent.OFF_TOPIC,
        refusal_reason="off_topic",
        language=detect_language(sanitized_messages[-1].content, lang_hint),
        retrieval_query="",
        retrieved=[],
        answer="",
        sources=[],
        prompt_tokens=0,
        completion_tokens=0,
        total_tokens=0,
        model_used="",
        fallback_used=False,
        refused=False,
        smalltalk=False,
        insufficient_context=False,
        guardrail_triggered=False,
        llm_called=False,
        tool_results=[],
        tool_selection_empty=False,
    )


def _merge_usage(
    state: ChatGraphState,
    usage: TokenUsage,
    *,
    model_used: str = "",
    fallback_used: bool = False,
) -> dict[str, object]:
    p = state["prompt_tokens"] + usage.prompt_tokens
    c = state["completion_tokens"] + usage.completion_tokens
    added_total = usage.total_tokens or (usage.prompt_tokens + usage.completion_tokens)
    t = state["total_tokens"] + added_total
    return {
        "prompt_tokens": p,
        "completion_tokens": c,
        "total_tokens": t,
        "model_used": model_used or state["model_used"],
        "fallback_used": state["fallback_used"] or fallback_used,
    }


def _dedupe_sources(chunks: Sequence[RetrievedChunk]) -> list[ChatSource]:
    seen: set[tuple[str, str | None]] = set()
    sources: list[ChatSource] = []
    for chunk in chunks:
        key = (chunk.doc_id, chunk.heading)
        if key in seen:
            continue
        seen.add(key)
        sources.append(ChatSource(doc_id=chunk.doc_id, source=chunk.source, heading=chunk.heading))
    return sources


def _dominant_failure(results: Sequence[ToolResult]) -> str:
    statuses = {r.status for r in results}
    if "forbidden" in statuses:
        return "forbidden"
    if "not_found" in statuses:
        return "not_found"
    return "unavailable"


def build_chat_graph(
    settings: Settings,
    service: GeminiService,
    tool_client: OwnDataApiClient | None = None,
) -> CompiledStateGraph[ChatGraphState, None, ChatGraphState, ChatGraphState]:
    """Build and compile the acyclic LangGraph chatbot state machine.

    `tool_client` carries the caller's bearer token for this request only; it is kept out
    of graph state so it can never be serialized into prompts, logs, or responses.
    """

    async def sanitize_node(state: ChatGraphState) -> dict[str, object]:
        cleaned_latest = sanitize_user_text(state["latest_message"])
        lang = detect_language(cleaned_latest, state["lang_hint"])
        return {
            "latest_message": cleaned_latest,
            "language": lang,
        }

    async def classify_node(state: ChatGraphState) -> dict[str, object]:
        latest = state["latest_message"]
        # pure emoji/punctuation has no words or numbers, so refuse deterministically as off-topic
        if not any(ch.isalnum() for ch in latest):
            return {
                "intent": ChatIntent.OFF_TOPIC,
                "language": state["lang_hint"],
                "refusal_reason": "off_topic",
                "retrieval_query": "",
                "llm_called": False,
            }

        prompt = build_classifier_prompt(
            latest_message=latest,
            history=state["history"],
            lang_hint=state["lang_hint"],
        )
        cls_res = await service.structured(
            _ClassificationOutput,
            prompt,
            system_prompt=CLASSIFIER_SYSTEM_PROMPT,
            temperature=0.0,
            max_output_tokens=settings.ai_max_output_tokens,
        )
        parsed = cls_res.data
        intent = parsed.intent

        if settings.ai_fake_llm and fake_own_data_intent(latest):
            intent = ChatIntent.OWN_DATA

        # deterministic defense-in-depth for blatant injection strings
        if has_obvious_injection(latest):
            intent = ChatIntent.PROMPT_INJECTION

        # in fake mode, use deterministic language detection for message language
        detected_lang: ChatLanguage = (
            detect_language(latest, state["lang_hint"])
            if settings.ai_fake_llm
            else parsed.language
        )

        refusal_reason = ""
        if intent == ChatIntent.PROMPT_INJECTION:
            refusal_reason = "prompt_injection"
        elif intent == ChatIntent.OFF_TOPIC:
            refusal_reason = "off_topic"
        elif intent == ChatIntent.OTHERS_DATA:
            # personal assistant only: bulk/cross-employee data stays in the app ui for every role
            refusal_reason = "others_data"
        elif state["mode"] == "public" and intent == ChatIntent.OWN_DATA:
            refusal_reason = "login_required_personal"
        elif state["mode"] == "public" and intent not in PUBLIC_ALLOWED_INTENTS:
            refusal_reason = "login_required"

        english_query = sanitize_user_text(parsed.english_query)
        if not english_query or settings.ai_fake_llm:
            english_query = latest

        updates: dict[str, object] = {
            "intent": intent,
            "language": detected_lang,
            "refusal_reason": refusal_reason,
            "retrieval_query": english_query,
            "llm_called": True,
        }
        updates.update(
            _merge_usage(
                state,
                cls_res.usage,
                model_used=cls_res.model_used,
                fallback_used=cls_res.fallback_used,
            )
        )
        return updates

    def route_after_classify(
        state: ChatGraphState,
    ) -> Literal["refuse", "smalltalk", "tool_agent", "retrieve"]:
        if state["refusal_reason"]:
            return "refuse"
        if state["intent"] == ChatIntent.SMALLTALK:
            return "smalltalk"
        if state["intent"] == ChatIntent.OWN_DATA and state["mode"] == "auth":
            return "tool_agent"
        return "retrieve"

    async def tool_agent_node(state: ChatGraphState) -> dict[str, object]:
        client = tool_client if state["mode"] == "auth" else None
        if client is None:
            return {"tool_results": [], "tool_selection_empty": False}

        latest = state["latest_message"]
        prompt = build_tool_selection_prompt(
            latest_message=latest,
            history=state["history"],
            today_wib=datetime.now(UTC).astimezone(WIB).strftime("%Y-%m-%d"),
        )
        fake_calls = [
            ToolCallRequest(name=name, args=args) for name, args in fake_tool_selection(latest)
        ]
        selection = await service.select_tool_calls(
            [SystemMessage(content=TOOL_SELECTION_SYSTEM_PROMPT), HumanMessage(content=prompt)],
            build_langchain_tools(client),
            max_calls=MAX_TOOL_CALLS_PER_TURN,
            fake_calls=fake_calls,
            max_output_tokens=256,
        )
        usage_updates = _merge_usage(
            state,
            selection.usage,
            model_used=selection.model_used,
            fallback_used=selection.fallback_used,
        )
        calls = unique_calls([(c.name, c.args) for c in selection.data])
        if not calls:
            return {**usage_updates, "tool_results": [], "tool_selection_empty": True}

        results = await asyncio.gather(
            *(execute_tool_call(name, args, client) for name, args in calls)
        )
        return {
            **usage_updates,
            "tool_results": list(results),
            "tool_selection_empty": False,
            "llm_called": True,
        }

    def route_after_tool_agent(
        state: ChatGraphState,
    ) -> Literal["retrieve", "tool_answer"]:
        # the model found no fitting tool: treat it as a documentation question instead
        if state["tool_selection_empty"]:
            return "retrieve"
        return "tool_answer"

    async def tool_answer_node(state: ChatGraphState) -> dict[str, object]:
        lang = state["language"]
        results = state["tool_results"]
        if not any(r.status == "ok" for r in results):
            failure = _dominant_failure(results) if results else "unavailable"
            return {"answer": TOOL_STATUS_COPY[failure][lang], "sources": []}

        messages = [
            SystemMessage(
                content=build_tool_answer_system_prompt(language=lang, roles=state["roles"])
            ),
            HumanMessage(
                content=build_tool_answer_user_prompt(
                    latest_message=state["latest_message"],
                    history=state["history"],
                    tool_results_json=[r.model_dump_json() for r in results],
                )
            ),
        ]
        tokens: list[str] = []
        done_event: StreamDone | None = None
        async for event in service.stream_chat(
            messages,
            temperature=0.0,
            max_output_tokens=settings.ai_max_output_tokens,
        ):
            if isinstance(event, StreamToken):
                tokens.append(event.text)
            elif isinstance(event, StreamError):
                if event.code == "AI_BAD_OUTPUT":
                    raise AIBadOutputError(event.message)
                raise AIUnavailableError(event.message)
            elif isinstance(event, StreamDone):
                done_event = event

        updates: dict[str, object] = {
            "answer": "".join(tokens).strip(),
            "sources": [],
            "llm_called": True,
        }
        if done_event is not None:
            updates.update(
                _merge_usage(
                    state,
                    done_event.usage,
                    model_used=done_event.model_used,
                    fallback_used=done_event.fallback_used,
                )
            )
        return updates

    async def refuse_node(state: ChatGraphState) -> dict[str, object]:
        lang = state["language"]
        reason = state["refusal_reason"] or "off_topic"
        copy_map = REFUSAL_COPY.get(reason, REFUSAL_COPY["off_topic"])
        return {
            "answer": copy_map[lang],
            "sources": [],
            "refused": True,
        }

    async def smalltalk_node(state: ChatGraphState) -> dict[str, object]:
        lang = state["language"]
        mode = state["mode"]
        return {
            "answer": SMALLTALK_COPY[mode][lang],
            "sources": [],
            "smalltalk": True,
        }

    async def retrieve_node(state: ChatGraphState) -> dict[str, object]:
        audience: Audience = "public" if state["mode"] == "public" else "auth"
        query = state["retrieval_query"] or state["latest_message"]
        if state["intent"] == ChatIntent.AUTHOR and "ridho" not in query.lower():
            query = f"Muhammad Ridho author Nakama HRIS LinkedIn GitHub {query}"

        chunks = await retrieve(
            query,
            audience_filter=audience,
            k=settings.ai_rag_top_k,
            min_score=settings.ai_rag_min_score,
            settings=settings,
            service=service,
        )

        # belt-and-suspenders guard in addition to SQL WHERE audience filter
        if state["mode"] == "public":
            chunks = [c for c in chunks if c.audience == "public"]

        wants_author = state["intent"] == ChatIntent.AUTHOR or any(
            kw in state["latest_message"].lower()
            for kw in ("author", "who built", "ridho", "linkedin", "github", "pencipta", "pembuat")
        )
        if wants_author:
            author_chunks = [c for c in chunks if c.doc_id == "public/author"]
            if not author_chunks and chunks:
                extra_author = await retrieve(
                    "Muhammad Ridho author Nakama HRIS LinkedIn GitHub",
                    audience_filter=audience,
                    k=2,
                    min_score=0.50,
                    settings=settings,
                    service=service,
                )
                author_chunks = [c for c in extra_author if c.doc_id == "public/author"]
            if author_chunks:
                seen_ids = {c.id for c in author_chunks}
                other_chunks = [c for c in chunks if c.id not in seen_ids]
                chunks = [*author_chunks, *other_chunks][: settings.ai_rag_top_k]

        return {
            "retrieved": chunks,
            "sources": _dedupe_sources(chunks),
        }

    def route_after_retrieve(
        state: ChatGraphState,
    ) -> Literal["no_context", "generate"]:
        if not state["retrieved"]:
            return "no_context"
        return "generate"

    async def no_context_node(state: ChatGraphState) -> dict[str, object]:
        lang = state["language"]
        mode = state["mode"]
        return {
            "answer": NO_CONTEXT_COPY[mode][lang],
            "sources": [],
            "insufficient_context": True,
        }

    async def generate_node(state: ChatGraphState) -> dict[str, object]:
        chunks = state["retrieved"]
        system_prompt = build_generation_system_prompt(
            mode=state["mode"],
            language=state["language"],
            roles=state["roles"],
            is_author_intent=state["intent"] == ChatIntent.AUTHOR,
        )
        user_prompt = build_generation_user_prompt(
            latest_message=state["latest_message"],
            history=state["history"],
            chunks=chunks,
        )
        messages = [
            SystemMessage(content=system_prompt),
            HumanMessage(content=user_prompt),
        ]

        tokens: list[str] = []
        done_event: StreamDone | None = None
        async for event in service.stream_chat(
            messages,
            temperature=0.0,
            max_output_tokens=settings.ai_max_output_tokens,
        ):
            if isinstance(event, StreamToken):
                tokens.append(event.text)
            elif isinstance(event, StreamError):
                if event.code == "AI_BAD_OUTPUT":
                    raise AIBadOutputError(event.message)
                raise AIUnavailableError(event.message)
            elif isinstance(event, StreamDone):
                done_event = event

        answer_text = "".join(tokens).strip()
        updates: dict[str, object] = {
            "answer": answer_text,
            "llm_called": True,
        }
        if done_event is not None:
            updates.update(
                _merge_usage(
                    state,
                    done_event.usage,
                    model_used=done_event.model_used,
                    fallback_used=done_event.fallback_used,
                )
            )
        return updates

    async def output_guardrail_node(state: ChatGraphState) -> dict[str, object]:
        lang = state["language"]
        ok, checked_text = check_output_safety(state["answer"])
        if not ok:
            return {
                "answer": GUARDRAIL_FALLBACK_COPY[lang],
                "sources": [],
                "guardrail_triggered": True,
            }

        # run optional LLM groundedness check only on borderline retrieval confidence
        chunks = state["retrieved"]
        top_score = max((c.score for c in chunks), default=0.0)
        is_borderline = top_score < (settings.ai_rag_min_score + 0.06)
        if not settings.ai_fake_llm and is_borderline and chunks:
            check_prompt = build_grounded_check_prompt(
                draft_answer=checked_text,
                chunks=chunks,
            )
            try:
                verdict = await service.structured(
                    _GroundedOutput,
                    check_prompt,
                    system_prompt=GROUNDED_CHECK_SYSTEM_PROMPT,
                    temperature=0.0,
                    max_output_tokens=settings.ai_max_output_tokens,
                )
                usage_updates = _merge_usage(state, verdict.usage)
                if not verdict.data.grounded:
                    return {
                        **usage_updates,
                        "answer": GUARDRAIL_FALLBACK_COPY[lang],
                        "sources": [],
                        "guardrail_triggered": True,
                    }
                return {**usage_updates, "answer": checked_text}
            except AIError:
                # fail closed on borderline groundedness verification errors
                return {
                    "answer": GUARDRAIL_FALLBACK_COPY[lang],
                    "sources": [],
                    "guardrail_triggered": True,
                }

        return {"answer": checked_text}

    graph: StateGraph[ChatGraphState, None, ChatGraphState, ChatGraphState] = StateGraph(
        ChatGraphState
    )
    graph.add_node("sanitize", sanitize_node)
    graph.add_node("classify", classify_node)
    graph.add_node("refuse", refuse_node)
    graph.add_node("smalltalk", smalltalk_node)
    graph.add_node("retrieve", retrieve_node)
    graph.add_node("no_context", no_context_node)
    graph.add_node("generate", generate_node)
    graph.add_node("tool_agent", tool_agent_node)
    graph.add_node("tool_answer", tool_answer_node)
    graph.add_node("output_guardrail", output_guardrail_node)

    graph.add_edge(START, "sanitize")
    graph.add_edge("sanitize", "classify")
    graph.add_conditional_edges(
        "classify",
        route_after_classify,
        {
            "refuse": "refuse",
            "smalltalk": "smalltalk",
            "tool_agent": "tool_agent",
            "retrieve": "retrieve",
        },
    )
    graph.add_edge("refuse", END)
    graph.add_edge("smalltalk", END)
    graph.add_conditional_edges(
        "tool_agent",
        route_after_tool_agent,
        {
            "retrieve": "retrieve",
            "tool_answer": "tool_answer",
        },
    )
    graph.add_edge("tool_answer", "output_guardrail")
    graph.add_conditional_edges(
        "retrieve",
        route_after_retrieve,
        {
            "no_context": "no_context",
            "generate": "generate",
        },
    )
    graph.add_edge("no_context", END)
    graph.add_edge("generate", "output_guardrail")
    graph.add_edge("output_guardrail", END)

    return graph.compile()


def _log_chat_outcome(
    *,
    mode: ChatMode,
    intent: str,
    retrieved_count: int,
    usage: TokenUsage,
    duration_ms: int,
    outcome: str,
    tool_calls: int = 0,
) -> None:
    logger.info(
        "chat completed",
        extra={
            "event": "chat_turn",
            "mode": mode,
            "intent": intent,
            "retrieved_count": retrieved_count,
            "tool_calls": tool_calls,
            "prompt_tokens": usage.prompt_tokens,
            "completion_tokens": usage.completion_tokens,
            "total_tokens": usage.total_tokens,
            "duration_ms": duration_ms,
            "outcome": outcome,
            "status": "error" if outcome == "error" else "ok",
        },
    )


def _outcome_label(state: ChatGraphState) -> str:
    if state["refused"]:
        return "refused"
    if state["smalltalk"]:
        return "smalltalk"
    if state["insufficient_context"]:
        return "no_context"
    if state["guardrail_triggered"]:
        return "guardrail_fallback"
    if state["tool_results"]:
        return "tool_answered"
    return "answered"


def prepare_chat_request(request: ChatRequest, settings: Settings) -> ChatGraphState:
    """Validate chat request bounds and build sanitized initial graph state."""
    return _validate_and_prepare_state(request, settings)


async def _execute_chat_graph(
    initial_state: ChatGraphState,
    *,
    settings: Settings,
    service: GeminiService,
    tool_client: OwnDataApiClient | None = None,
) -> ChatResponse:
    """Execute the compiled LangGraph state machine from a validated initial state."""
    started = time.monotonic()
    compiled = build_chat_graph(settings, service, tool_client)

    try:
        # langgraph ainvoke typing widens to dict[str, Any]; state schema is ChatGraphState
        final_state = cast(ChatGraphState, await compiled.ainvoke(initial_state))
    except AIError:
        duration_ms = int((time.monotonic() - started) * 1000)
        _log_chat_outcome(
            mode=initial_state["mode"],
            intent="unknown",
            retrieved_count=0,
            usage=TokenUsage(),
            duration_ms=duration_ms,
            outcome="error",
        )
        raise

    usage = TokenUsage(
        prompt_tokens=final_state["prompt_tokens"],
        completion_tokens=final_state["completion_tokens"],
        total_tokens=final_state["total_tokens"],
    )
    duration_ms = int((time.monotonic() - started) * 1000)
    _log_chat_outcome(
        mode=final_state["mode"],
        intent=final_state["intent"].value,
        retrieved_count=len(final_state["retrieved"]),
        usage=usage,
        duration_ms=duration_ms,
        outcome=_outcome_label(final_state),
        tool_calls=len(final_state["tool_results"]),
    )

    return ChatResponse(
        answer=final_state["answer"],
        sources=final_state["sources"],
        intent=final_state["intent"].value,
        language=final_state["language"],
        usage=usage,
        model_used=final_state["model_used"],
        fallback_used=final_state["fallback_used"],
        flags=ChatFlags(
            refused=final_state["refused"],
            smalltalk=final_state["smalltalk"],
            insufficient_context=final_state["insufficient_context"],
            guardrail_triggered=final_state["guardrail_triggered"],
            llm_called=final_state["llm_called"],
        ),
        tools=[ChatToolUse(tool=r.tool, status=r.status) for r in final_state["tool_results"]],
    )


async def run_chat_graph(
    request: ChatRequest,
    *,
    settings: Settings,
    service: GeminiService,
    tool_client: OwnDataApiClient | None = None,
) -> ChatResponse:
    """Execute the full guarded LangGraph chatbot flow and return a single response."""
    initial_state = prepare_chat_request(request, settings)
    return await _execute_chat_graph(
        initial_state, settings=settings, service=service, tool_client=tool_client
    )


def _format_sse(event: str, payload: dict[str, object]) -> str:
    return f"event: {event}\ndata: {json.dumps(payload, separators=(',', ':'))}\n\n"


def _chunk_answer_for_sse(text: str) -> list[str]:
    words = text.split(" ")
    if len(words) <= 1:
        return [text] if text else []
    chunks: list[str] = []
    step = 3
    for idx in range(0, len(words), step):
        piece = " ".join(words[idx : idx + step])
        if idx + step < len(words):
            piece += " "
        chunks.append(piece)
    return chunks


async def stream_chat_graph(
    initial_state: ChatGraphState,
    *,
    settings: Settings,
    service: GeminiService,
    is_disconnected: Callable[[], Awaitable[bool]] | None = None,
    tool_client: OwnDataApiClient | None = None,
) -> AsyncIterator[str]:
    """Run the guarded LangGraph flow and emit typed SSE frames (token/sources/done/error)."""
    try:
        result = await _execute_chat_graph(
            initial_state, settings=settings, service=service, tool_client=tool_client
        )
    except AIError as exc:
        safe_message = (
            "AI service is currently unavailable" if exc.code == "AI_UNAVAILABLE" else exc.message
        )
        yield _format_sse("error", {"code": exc.code, "message": safe_message})
        return
    except asyncio.CancelledError:
        raise
    except Exception:
        yield _format_sse(
            "error",
            {"code": "AI_UNAVAILABLE", "message": "AI service is currently unavailable"},
        )
        return

    for piece in _chunk_answer_for_sse(result.answer):
        if is_disconnected is not None and await is_disconnected():
            return
        yield _format_sse("token", {"text": piece})
        await asyncio.sleep(0)

    if is_disconnected is not None and await is_disconnected():
        return
    yield _format_sse(
        "sources",
        {"sources": [src.model_dump() for src in result.sources]},
    )
    yield _format_sse(
        "done",
        {
            "usage": result.usage.model_dump(),
            "intent": result.intent,
            "language": result.language,
            "model_used": result.model_used,
            "fallback_used": result.fallback_used,
            "flags": result.flags.model_dump(),
            "tools": [use.model_dump() for use in result.tools],
        },
    )
