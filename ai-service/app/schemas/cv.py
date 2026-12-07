"""Pydantic schemas and deterministic post-processing for CV extraction."""

from __future__ import annotations

import math
import re
from urllib.parse import urlparse

from pydantic import BaseModel, Field

from app.schemas import TokenUsage

MAX_SKILLS = 30
MAX_EDUCATION = 5
MAX_EXPERIENCE = 8
MAX_LANGUAGES = 15

_CONTROL_CHAR_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_MULTI_SPACE_RE = re.compile(r"[ \t\r\f\v]+")
_MULTI_NEWLINE_RE = re.compile(r"\n{3,}")
_EMAIL_RE = re.compile(r"^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$")
_YEAR_RE = re.compile(r"^(19\d{2}|20\d{2}|2100)$")
_YYYY_MM_RE = re.compile(r"^(19\d{2}|20\d{2}|2100)-(0?[1-9]|1[0-2])$")
_MM_YYYY_RE = re.compile(r"^(0?[1-9]|1[0-2])[/-](19\d{2}|20\d{2}|2100)$")

_MONTH_MAP: dict[str, str] = {
    "jan": "01",
    "january": "01",
    "januari": "01",
    "feb": "02",
    "february": "02",
    "februari": "02",
    "mar": "03",
    "march": "03",
    "maret": "03",
    "apr": "04",
    "april": "04",
    "may": "05",
    "mei": "05",
    "jun": "06",
    "june": "06",
    "juni": "06",
    "jul": "07",
    "july": "07",
    "juli": "07",
    "aug": "08",
    "august": "08",
    "agustus": "08",
    "agu": "08",
    "sep": "09",
    "sept": "09",
    "september": "09",
    "oct": "10",
    "october": "10",
    "oktober": "10",
    "okt": "10",
    "nov": "11",
    "november": "11",
    "dec": "12",
    "december": "12",
    "desember": "12",
    "des": "12",
}
_MONTH_YEAR_RE = re.compile(r"^([a-zA-Z]+)\.?\s+(19\d{2}|20\d{2}|2100)$")
_PRESENT_TOKENS = frozenset({"present", "current", "now", "ongoing", "sekarang", "saat ini"})


class CVEducationItem(BaseModel):
    """Normalized education entry extracted from a CV."""

    institution: str | None = None
    degree: str | None = None
    field: str | None = None
    start_year: str | None = None
    end_year: str | None = None


class CVExperienceItem(BaseModel):
    """Normalized work experience entry extracted from a CV."""

    company: str | None = None
    title: str | None = None
    start: str | None = None
    end: str | None = None
    description: str | None = None


class CVConfidence(BaseModel):
    """Coarse informational extraction confidence."""

    overall: float = Field(default=0.0, ge=0.0, le=1.0)


class CVProfile(BaseModel):
    """Normalized, nullable candidate profile returned to the Go gateway."""

    full_name: str | None = None
    email: str | None = None
    phone: str | None = None
    location: str | None = None
    headline: str | None = None
    summary: str | None = None
    years_experience: float | None = None
    linkedin_url: str | None = None
    github_url: str | None = None
    portfolio_url: str | None = None
    skills: list[str] = Field(default_factory=list)
    education: list[CVEducationItem] = Field(default_factory=list)
    experience: list[CVExperienceItem] = Field(default_factory=list)
    languages: list[str] = Field(default_factory=list)
    confidence: CVConfidence = Field(default_factory=CVConfidence)
    text_extracted: bool = True
    text_truncated: bool = False


class CVExtractResponse(BaseModel):
    """Internal ai-service response for /v1/cv/extract including token usage."""

    profile: CVProfile
    usage: TokenUsage
    model_used: str
    fallback_used: bool


class RawCVEducationItem(BaseModel):
    """Permissive LLM schema for an education item before code normalisation."""

    institution: str | None = Field(default=None, description="School or university name, or null")
    degree: str | None = Field(default=None, description="Degree or certification, or null")
    field: str | None = Field(default=None, description="Field of study / major, or null")
    start_year: str | None = Field(
        default=None, description="4-digit start year if stated, or null"
    )
    end_year: str | None = Field(
        default=None, description="4-digit end year or 'Present' if stated, or null"
    )


class RawCVExperienceItem(BaseModel):
    """Permissive LLM schema for a work experience item before code normalisation."""

    company: str | None = Field(default=None, description="Employer / company name, or null")
    title: str | None = Field(default=None, description="Job title / role, or null")
    start: str | None = Field(
        default=None, description="Start date as 'YYYY-MM' or 'YYYY', or null"
    )
    end: str | None = Field(
        default=None, description="End date as 'YYYY-MM', 'YYYY', or 'Present', or null"
    )
    description: str | None = Field(
        default=None,
        description="Brief summary of responsibilities copied/condensed from CV, or null",
    )


class RawCVConfidence(BaseModel):
    """LLM self-assessed extraction confidence."""

    overall: float = Field(default=0.0, description="Coarse confidence score from 0.0 to 1.0")


class RawCVExtraction(BaseModel):
    """Structured output schema passed to Gemini before strict code validation."""

    full_name: str | None = Field(
        default=None, description="Candidate full name if explicitly stated"
    )
    email: str | None = Field(default=None, description="Email address if explicitly stated")
    phone: str | None = Field(default=None, description="Phone number exactly as written, or null")
    location: str | None = Field(
        default=None, description="City/country as written in the CV, or null"
    )
    headline: str | None = Field(
        default=None, description="Current or most recent job title, or null"
    )
    summary: str | None = Field(
        default=None,
        description=(
            "1-3 sentence professional summary derived only from explicit CV facts, or null"
        ),
    )
    years_experience: float | None = Field(
        default=None,
        description=(
            "Total years of experience only if stated or clearly derivable from dates; else null"
        ),
    )
    linkedin_url: str | None = Field(default=None, description="LinkedIn URL if explicitly stated")
    github_url: str | None = Field(default=None, description="GitHub URL if explicitly stated")
    portfolio_url: str | None = Field(
        default=None, description="Personal website or portfolio URL if explicitly stated"
    )
    skills: list[str] = Field(
        default_factory=list, description="Explicitly listed skills as written (max 30)"
    )
    education: list[RawCVEducationItem] = Field(
        default_factory=list, description="Education history (max 5)"
    )
    experience: list[RawCVExperienceItem] = Field(
        default_factory=list, description="Work experience history (max 8)"
    )
    languages: list[str] = Field(
        default_factory=list, description="Spoken/written languages explicitly stated"
    )
    confidence: RawCVConfidence = Field(
        default_factory=RawCVConfidence,
        description="Coarse confidence score between 0.0 and 1.0",
    )


def _clean_text(value: str | None, *, max_len: int, preserve_newlines: bool = False) -> str | None:
    if value is None:
        return None
    cleaned = _CONTROL_CHAR_RE.sub("", value)
    if preserve_newlines:
        lines = [_MULTI_SPACE_RE.sub(" ", line).strip() for line in cleaned.splitlines()]
        cleaned = _MULTI_NEWLINE_RE.sub("\n\n", "\n".join(lines)).strip()
    else:
        cleaned = _MULTI_SPACE_RE.sub(" ", cleaned.replace("\n", " ")).strip()
    if not cleaned:
        return None
    if len(cleaned) > max_len:
        cleaned = cleaned[:max_len].rstrip()
    return cleaned or None


def normalize_email(value: str | None) -> str | None:
    """Lowercase and validate email format in code; drop invalid values."""
    cleaned = _clean_text(value, max_len=254)
    if cleaned is None:
        return None
    lowered = cleaned.lower()
    if not _EMAIL_RE.match(lowered):
        return None
    return lowered


def normalize_phone(value: str | None) -> str | None:
    """Preserve phone as written while rejecting non-phone noise."""
    cleaned = _clean_text(value, max_len=30)
    if cleaned is None:
        return None
    digits = sum(1 for ch in cleaned if ch.isdigit())
    if digits < 6:
        return None
    return cleaned


def normalize_http_url(value: str | None) -> str | None:
    """Allow only explicit http(s) URLs with a valid network host."""
    cleaned = _clean_text(value, max_len=500)
    if cleaned is None:
        return None
    if any(ch.isspace() for ch in cleaned):
        return None
    parsed = urlparse(cleaned)
    scheme = parsed.scheme.lower()
    host = (parsed.hostname or "").strip()
    if scheme not in ("http", "https") or not host or "." not in host:
        return None
    return cleaned


def normalize_year(value: str | None, *, allow_present: bool) -> str | None:
    """Normalize an education year to 4 digits or 'Present'."""
    cleaned = _clean_text(value, max_len=20)
    if cleaned is None:
        return None
    lowered = cleaned.lower()
    if allow_present and lowered in _PRESENT_TOKENS:
        return "Present"
    if _YEAR_RE.match(cleaned):
        return cleaned
    # extract a single unambiguous 4-digit year from strings like "2020-05"
    ym = _YYYY_MM_RE.match(cleaned)
    if ym:
        return ym.group(1)
    return None


def normalize_exp_date(value: str | None, *, allow_present: bool) -> str | None:
    """Normalize experience start/end date to 'YYYY-MM', 'YYYY', or 'Present'."""
    cleaned = _clean_text(value, max_len=32)
    if cleaned is None:
        return None
    lowered = cleaned.lower()
    if allow_present and lowered in _PRESENT_TOKENS:
        return "Present"
    if _YEAR_RE.match(cleaned):
        return cleaned
    ym = _YYYY_MM_RE.match(cleaned)
    if ym:
        return f"{ym.group(1)}-{int(ym.group(2)):02d}"
    my = _MM_YYYY_RE.match(cleaned)
    if my:
        return f"{my.group(2)}-{int(my.group(1)):02d}"
    month_match = _MONTH_YEAR_RE.match(cleaned)
    if month_match:
        month_num = _MONTH_MAP.get(month_match.group(1).lower())
        if month_num is not None:
            return f"{month_match.group(2)}-{month_num}"
    return None


def _dedupe_strings(values: list[str], *, max_items: int, max_len: int) -> list[str]:
    result: list[str] = []
    seen: set[str] = set()
    for raw in values:
        cleaned = _clean_text(raw, max_len=max_len)
        if cleaned is None:
            continue
        key = cleaned.lower()
        if key in seen:
            continue
        seen.add(key)
        result.append(cleaned)
        if len(result) >= max_items:
            break
    return result


def normalize_cv_profile(
    raw: RawCVExtraction,
    *,
    text_extracted: bool = True,
    text_truncated: bool = False,
) -> CVProfile:
    """Validate, cap, and normalize raw model CV output into a safe CVProfile."""
    years_exp: float | None = None
    if (
        raw.years_experience is not None
        and math.isfinite(raw.years_experience)
        and 0.0 <= raw.years_experience <= 70.0
    ):
        years_exp = round(raw.years_experience, 1)

    education: list[CVEducationItem] = []
    for edu in raw.education:
        edu_item = CVEducationItem(
            institution=_clean_text(edu.institution, max_len=150),
            degree=_clean_text(edu.degree, max_len=120),
            field=_clean_text(edu.field, max_len=120),
            start_year=normalize_year(edu.start_year, allow_present=False),
            end_year=normalize_year(edu.end_year, allow_present=True),
        )
        if any(
            v is not None
            for v in (
                edu_item.institution,
                edu_item.degree,
                edu_item.field,
                edu_item.start_year,
                edu_item.end_year,
            )
        ):
            education.append(edu_item)
        if len(education) >= MAX_EDUCATION:
            break

    experience: list[CVExperienceItem] = []
    for exp in raw.experience:
        exp_item = CVExperienceItem(
            company=_clean_text(exp.company, max_len=150),
            title=_clean_text(exp.title, max_len=150),
            start=normalize_exp_date(exp.start, allow_present=False),
            end=normalize_exp_date(exp.end, allow_present=True),
            description=_clean_text(exp.description, max_len=600, preserve_newlines=True),
        )
        if exp_item.company is not None or exp_item.title is not None:
            experience.append(exp_item)
        if len(experience) >= MAX_EXPERIENCE:
            break

    conf_val = raw.confidence.overall if math.isfinite(raw.confidence.overall) else 0.0
    conf_clamped = round(max(0.0, min(1.0, conf_val)), 2) if text_extracted else 0.0

    return CVProfile(
        full_name=_clean_text(raw.full_name, max_len=150),
        email=normalize_email(raw.email),
        phone=normalize_phone(raw.phone),
        location=_clean_text(raw.location, max_len=150),
        headline=_clean_text(raw.headline, max_len=150),
        summary=_clean_text(raw.summary, max_len=1000, preserve_newlines=True),
        years_experience=years_exp,
        linkedin_url=normalize_http_url(raw.linkedin_url),
        github_url=normalize_http_url(raw.github_url),
        portfolio_url=normalize_http_url(raw.portfolio_url),
        skills=_dedupe_strings(raw.skills, max_items=MAX_SKILLS, max_len=80),
        education=education,
        experience=experience,
        languages=_dedupe_strings(raw.languages, max_items=MAX_LANGUAGES, max_len=60),
        confidence=CVConfidence(overall=conf_clamped),
        text_extracted=text_extracted,
        text_truncated=text_truncated,
    )
