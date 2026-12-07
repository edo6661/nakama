"""Application settings loaded from environment variables."""

from functools import lru_cache
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

FakeFailMode = Literal["none", "primary", "all", "quota", "key"]


class Settings(BaseSettings):
    """Typed configuration for the AI sidecar."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_env: str = Field(default="development", alias="APP_ENV")
    log_level: str = Field(default="INFO", alias="LOG_LEVEL")
    ai_service_port: int = Field(default=8001, alias="AI_SERVICE_PORT")
    ai_service_secret: str = Field(default="", alias="AI_SERVICE_SECRET")

    gemini_api_key: str = Field(default="", alias="GEMINI_API_KEY")
    gemini_model: str = Field(default="gemini-3.6-flash", alias="GEMINI_MODEL")
    gemini_fallback_models: str = Field(
        default="gemini-3.5-flash,gemini-3.5-flash-lite",
        alias="GEMINI_FALLBACK_MODELS",
    )
    gemini_embedding_model: str = Field(
        default="gemini-embedding-001",
        alias="GEMINI_EMBEDDING_MODEL",
    )
    gemini_embedding_fallback_models: str = Field(
        default="",
        alias="GEMINI_EMBEDDING_FALLBACK_MODELS",
    )
    ai_embedding_dim: int = Field(default=768, alias="AI_EMBEDDING_DIM", ge=1)

    ai_llm_total_timeout_s: float = Field(default=25.0, alias="AI_LLM_TOTAL_TIMEOUT_S", gt=0.0)
    ai_llm_per_model_timeout_s: float = Field(
        default=12.0,
        alias="AI_LLM_PER_MODEL_TIMEOUT_S",
        gt=0.0,
    )
    ai_llm_max_retries: int = Field(default=1, alias="AI_LLM_MAX_RETRIES", ge=0, le=5)
    ai_model_cooldown_s: float = Field(default=60.0, alias="AI_MODEL_COOLDOWN_S", gt=0.0)
    ai_model_failure_threshold: int = Field(
        default=2,
        alias="AI_MODEL_FAILURE_THRESHOLD",
        ge=1,
        le=10,
    )
    ai_provider_cooldown_s: float = Field(
        default=1800.0,
        alias="AI_PROVIDER_COOLDOWN_S",
        gt=0.0,
    )

    ai_max_input_chars: int = Field(default=500, alias="AI_MAX_INPUT_CHARS", ge=1)
    ai_max_history_messages: int = Field(default=6, alias="AI_MAX_HISTORY_MESSAGES", ge=0)
    ai_max_output_tokens: int = Field(default=1024, alias="AI_MAX_OUTPUT_TOKENS", ge=1)

    ai_database_url: str = Field(default="", alias="AI_DATABASE_URL")
    ai_ingest_database_url: str = Field(default="", alias="AI_INGEST_DATABASE_URL")
    ai_auto_ingest: bool = Field(default=False, alias="AI_AUTO_INGEST")
    ai_rag_min_score: float = Field(default=0.62, alias="AI_RAG_MIN_SCORE", ge=0.0, le=1.0)
    ai_rag_top_k: int = Field(default=6, alias="AI_RAG_TOP_K", ge=1, le=20)
    ai_rag_knowledge_dir: str = Field(default="knowledge", alias="AI_RAG_KNOWLEDGE_DIR")

    ai_tool_api_base_url: str = Field(default="", alias="AI_TOOL_API_BASE_URL")
    ai_tool_timeout_s: float = Field(default=5.0, alias="AI_TOOL_TIMEOUT_S", gt=0.0, le=30.0)
    ai_tool_max_response_bytes: int = Field(
        default=262144,
        alias="AI_TOOL_MAX_RESPONSE_BYTES",
        ge=1024,
        le=2097152,
    )

    ai_fake_llm: bool = Field(default=False, alias="AI_FAKE_LLM")
    ai_fake_llm_fail: FakeFailMode = Field(default="none", alias="AI_FAKE_LLM_FAIL")

    @field_validator("ai_fake_llm_fail", mode="before")
    @classmethod
    def _normalize_fake_fail(cls, value: object) -> str:
        if value is None or str(value).strip() == "":
            return "none"
        return str(value).strip().lower()

    @property
    def is_production(self) -> bool:
        return self.app_env.strip().lower() == "production"

    @property
    def llm_configured(self) -> bool:
        return bool(self.gemini_api_key.strip())

    @property
    def fallback_models(self) -> list[str]:
        return _parse_csv(self.gemini_fallback_models)

    @property
    def embedding_fallback_models(self) -> list[str]:
        return _parse_csv(self.gemini_embedding_fallback_models)

    @property
    def effective_ingest_database_url(self) -> str:
        return (self.ai_ingest_database_url or self.ai_database_url).strip()

    def validate_startup_safety(self) -> None:
        """Prevent dev-only stubs from running in production."""
        if self.ai_fake_llm and self.is_production:
            raise RuntimeError("AI_FAKE_LLM=true is forbidden when APP_ENV=production")


def _parse_csv(raw: str) -> list[str]:
    items: list[str] = []
    seen: set[str] = set()
    for part in raw.split(","):
        cleaned = part.strip()
        if cleaned and cleaned not in seen:
            seen.add(cleaned)
            items.append(cleaned)
    return items


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached settings instance."""
    return Settings()
