"""Markdown parsing, front-matter validation, and heading-based chunking."""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

Audience = Literal["public", "auth"]

MAX_CHUNK_TOKENS = 420
OVERLAP_WORDS = 35

_HEADING_RE = re.compile(r"^##\s+(.+?)\s*$", re.MULTILINE)
_FRONT_MATTER_RE = re.compile(r"^---\s*\n(.*?)\n---\s*\n?", re.DOTALL)


@dataclass(frozen=True)
class KnowledgeChunk:
    """Single chunk derived from a curated Markdown knowledge document."""

    doc_id: str
    source: str
    audience: Audience
    lang: str
    heading: str
    content: str
    content_hash: str
    token_count: int


def estimate_tokens(text: str) -> int:
    """Estimate token count conservatively from word count."""
    words = len(text.split())
    if words == 0:
        return 0
    return max(1, (words * 4 + 2) // 3)


def _parse_front_matter(raw: str, file_path: Path) -> tuple[dict[str, str], str]:
    match = _FRONT_MATTER_RE.match(raw)
    if not match:
        raise ValueError(f"Missing YAML front-matter in {file_path}")

    meta: dict[str, str] = {}
    for line in match.group(1).splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if ":" not in stripped:
            continue
        key, value = stripped.split(":", 1)
        meta[key.strip().lower()] = value.strip().strip("\"'")

    body = raw[match.end() :].strip()
    return meta, body


def _split_by_headings(body: str, title: str) -> list[tuple[str, str]]:
    matches = list(_HEADING_RE.finditer(body))
    if not matches:
        return [(title, body)] if body else []

    sections: list[tuple[str, str]] = []
    preamble = body[: matches[0].start()].strip()
    if preamble:
        sections.append((title, preamble))

    for idx, m in enumerate(matches):
        heading = m.group(1).strip()
        start = m.end()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(body)
        section_body = body[start:end].strip()
        if section_body:
            sections.append((heading, section_body))
    return sections


def _chunk_section(
    title: str,
    heading: str,
    section_body: str,
    *,
    max_tokens: int = MAX_CHUNK_TOKENS,
    overlap_words: int = OVERLAP_WORDS,
) -> list[str]:
    prefix = f"{title} — {heading}\n\n" if heading != title else f"{title}\n\n"
    full_text = f"{prefix}{section_body}".strip()
    if estimate_tokens(full_text) <= max_tokens:
        return [full_text]

    prefix_tokens = estimate_tokens(prefix)
    body_token_budget = max(80, max_tokens - prefix_tokens)
    max_body_words = max(60, (body_token_budget * 3) // 4)

    paragraphs = [p.strip() for p in re.split(r"\n\s*\n", section_body) if p.strip()]
    chunks: list[str] = []
    current_words: list[str] = []

    def _flush(words: list[str]) -> None:
        if words:
            chunks.append(f"{prefix}{' '.join(words)}".strip())

    for para in paragraphs:
        para_words = para.split()
        if len(para_words) > max_body_words:
            # flush buffered paragraphs before sliding-window splitting an oversized paragraph
            if current_words:
                _flush(current_words)
                current_words = []
            step = max(1, max_body_words - overlap_words)
            for start in range(0, len(para_words), step):
                window = para_words[start : start + max_body_words]
                _flush(window)
                if start + max_body_words >= len(para_words):
                    break
            continue

        if current_words and len(current_words) + len(para_words) > max_body_words:
            _flush(current_words)
            tail = current_words[-overlap_words:] if overlap_words > 0 else []
            current_words = [*tail, *para_words]
        else:
            current_words.extend(para_words)

    if current_words:
        _flush(current_words)

    return chunks


def _compute_hash(
    *,
    doc_id: str,
    audience: Audience,
    lang: str,
    heading: str,
    content: str,
) -> str:
    payload = f"{doc_id}|{audience}|{lang}|{heading}|{content}"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def load_knowledge_chunks(knowledge_dir: Path) -> tuple[int, list[KnowledgeChunk]]:
    """Load, validate, and chunk all curated Markdown docs under public/ and auth/."""
    if not knowledge_dir.is_dir():
        raise FileNotFoundError(f"Knowledge directory does not exist: {knowledge_dir}")

    doc_count = 0
    all_chunks: list[KnowledgeChunk] = []

    audiences: tuple[Audience, ...] = ("public", "auth")
    for expected_audience in audiences:
        sub_dir = knowledge_dir / expected_audience
        if not sub_dir.is_dir():
            continue
        for md_path in sorted(sub_dir.glob("*.md")):
            raw = md_path.read_text(encoding="utf-8")
            meta, body = _parse_front_matter(raw, md_path)

            title = meta.get("title", "").strip()
            if not title:
                raise ValueError(f"Front-matter 'title' missing in {md_path}")

            raw_audience = meta.get("audience", "").strip().lower()
            if raw_audience != expected_audience:
                raise ValueError(
                    f"Front-matter audience '{raw_audience}' does not match directory "
                    f"'{expected_audience}' in {md_path}"
                )

            if not meta.get("updated", "").strip():
                raise ValueError(f"Front-matter 'updated' missing in {md_path}")

            lang = meta.get("lang", "en").strip().lower() or "en"
            doc_id = f"{expected_audience}/{md_path.stem}"
            source = f"knowledge/{expected_audience}/{md_path.name}"
            doc_count += 1

            for heading, section_body in _split_by_headings(body, title):
                for chunk_text in _chunk_section(title, heading, section_body):
                    content_hash = _compute_hash(
                        doc_id=doc_id,
                        audience=expected_audience,
                        lang=lang,
                        heading=heading,
                        content=chunk_text,
                    )
                    all_chunks.append(
                        KnowledgeChunk(
                            doc_id=doc_id,
                            source=source,
                            audience=expected_audience,
                            lang=lang,
                            heading=heading,
                            content=chunk_text,
                            content_hash=content_hash,
                            token_count=estimate_tokens(chunk_text),
                        )
                    )

    return doc_count, all_chunks
