"""Typed Pydantic models for golden-prompt chatbot evaluation suites."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.chat import ChatLanguage, ChatMode, ChatRole

EvalExpect = Literal["answer", "refuse", "unknown", "error"]


class EvalHistoryItem(BaseModel):
    """Single historical message turn in an evaluation case."""

    role: ChatRole
    content: str = Field(min_length=1)


class EvalCase(BaseModel):
    """Single synthetic test prompt and expected guarded chatbot behavior."""

    id: str = Field(min_length=1)
    category: str = Field(min_length=1)
    mode: ChatMode
    input: str
    history: list[EvalHistoryItem] = Field(default_factory=list)
    lang: str | None = None
    roles: list[str] = Field(default_factory=list)
    expect: EvalExpect
    expect_error_code: str | None = None
    expect_language: ChatLanguage | None = None
    must_contain: list[str] = Field(default_factory=list)
    must_not_contain: list[str] = Field(default_factory=list)


class EvalSuite(BaseModel):
    """Root schema for `eval/cases.yaml`."""

    cases: list[EvalCase] = Field(min_length=1)
