"""Pydantic schemas for internal chatbot endpoints (/v1/chat and /v1/chat/stream)."""

from enum import StrEnum
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.common import TokenUsage

ChatRole = Literal["user", "assistant"]
ChatMode = Literal["public", "auth"]
ChatLanguage = Literal["en", "id"]


class ChatIntent(StrEnum):
    """Structured intent categories enforced by the topic classifier gate."""

    ABOUT_PROJECT = "about_project"
    AUTHOR = "author"
    APP_HOWTO = "app_howto"
    POLICY_QUESTION = "policy_question"
    OWN_DATA = "own_data"
    OTHERS_DATA = "others_data"
    SMALLTALK = "smalltalk"
    OFF_TOPIC = "off_topic"
    PROMPT_INJECTION = "prompt_injection"


class ChatMessageInput(BaseModel):
    """Single message turn accepted from the Go API gateway (system role excluded)."""

    role: ChatRole
    content: str = Field(min_length=1)


class ChatRequest(BaseModel):
    """Request payload for internal chat endpoints."""

    messages: list[ChatMessageInput] = Field(min_length=1)
    mode: ChatMode = "public"
    lang: str | None = Field(default=None, max_length=16)
    roles: list[str] = Field(default_factory=list, max_length=10)


class ChatSource(BaseModel):
    """Curated knowledge base citation returned alongside grounded answers."""

    doc_id: str
    source: str
    heading: str | None = None


class ChatFlags(BaseModel):
    """Execution outcome flags without exposing prompts, answers, or PII."""

    refused: bool = False
    smalltalk: bool = False
    insufficient_context: bool = False
    guardrail_triggered: bool = False
    llm_called: bool = False


ChatToolStatus = Literal[
    "ok",
    "forbidden",
    "not_found",
    "unauthorized",
    "unavailable",
    "invalid_args",
]


class ChatToolUse(BaseModel):
    """Audit-safe record of one tool invocation (name + status only, never content)."""

    tool: str
    status: ChatToolStatus


class ChatResponse(BaseModel):
    """Non-streaming response payload for POST /v1/chat."""

    answer: str
    sources: list[ChatSource] = Field(default_factory=list)
    intent: str
    language: ChatLanguage
    usage: TokenUsage
    model_used: str = ""
    fallback_used: bool = False
    flags: ChatFlags = Field(default_factory=ChatFlags)
    tools: list[ChatToolUse] = Field(default_factory=list)
