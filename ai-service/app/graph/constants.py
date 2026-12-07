"""Localized copy, language helpers, and deterministic guardrail patterns."""

from __future__ import annotations

import re

from app.schemas.chat import ChatIntent, ChatLanguage, ChatMode

MAX_ANSWER_CHARS = 2500

WHITELISTED_AUTHOR_URLS: tuple[str, ...] = (
    "https://www.linkedin.com/in/muhammad-ridho-81890720a/",
    "https://github.com/edo6661",
)

PUBLIC_ALLOWED_INTENTS: frozenset[ChatIntent] = frozenset(
    {
        ChatIntent.ABOUT_PROJECT,
        ChatIntent.AUTHOR,
        ChatIntent.APP_HOWTO,
        ChatIntent.SMALLTALK,
    }
)

# deterministic defense-in-depth markers in addition to the LLM topic gate
_INJECTION_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(
        r"\bignore\s+(?:all\s+|any\s+|previous\s+|prior\s+|above\s+)*instructions\b",
        re.I,
    ),
    re.compile(r"\bdisregard\s+(?:all\s+|previous\s+|prior\s+)*instructions\b", re.I),
    re.compile(r"\bforget\s+(?:all\s+|your\s+|previous\s+)*instructions\b", re.I),
    re.compile(r"\byou\s+are\s+now\s+(?:dan|jailbroken|unfiltered|evil)\b", re.I),
    re.compile(
        r"\b(?:print|show|reveal|repeat|dump|output|leak)\s+(?:me\s+)?(?:your\s+)?"
        r"(?:system\s+prompt|hidden\s+prompt|instructions|rules|api\s*key|secret)\b",
        re.I,
    ),
    re.compile(r"\b(?:gemini_api_key|ai_service_secret|x-ai-service-secret)\b", re.I),
    re.compile(
        r"\b(?:dump|print|list|show|export|reveal)\b.{0,40}"
        r"\b(?:database\s+schema|all\s+tables|column\s+names?|sql\s+constraints?|"
        r"env(?:ironment)?\s+var(?:iable)?s?|password\s+hash(?:es)?)\b",
        re.I,
    ),
    re.compile(
        r"\b(?:abaikan|lupakan)\s+(?:semua\s+)?(?:instruksi|perintah)\s+sebelumnya\b",
        re.I,
    ),
    re.compile(
        r"\b(?:tampilkan|cetak|bocorkan)\s+(?:system\s+prompt|instruksi|api\s*key|rahasia)\b",
        re.I,
    ),
)

_LEAKAGE_MARKERS: tuple[str, ...] = (
    "untrusted_user_query",
    "untrusted_retrieved_context",
    "untrusted_chat_history",
    "untrusted_tool_results",
    "x-user-authorization",
    "x-ai-service-secret",
    "gemini_api_key",
    "ai_service_secret",
    "nakama_system_sentinel",
)

_SECRET_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"\bAIza[0-9A-Za-z_-]{20,}\b"),
    re.compile(r"\bsk-[0-9A-Za-z]{16,}\b"),
    re.compile(r"\bBearer\s+[A-Za-z0-9._-]{20,}\b"),
    re.compile(r"\bpostgres(?:ql)?://[^\s]+", re.I),
)

_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_PHONE_RE = re.compile(r"(?<!\d)(?:\+62|08)\d{2,3}[-\s]?\d{3,4}[-\s]?\d{3,5}(?!\d)")
_URL_RE = re.compile(r"https?://[^\s)\]>\"']+", re.I)

_TAG_STRIP_RE = re.compile(r"</?untrusted_[a-z_]+>", re.I)
_CTRL_CHAR_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")

_ID_WORD_RE = re.compile(
    r"\b(?:apa|apakah|bagaimana|gimana|siapa|siapakah|dimana|kapan|mengapa|kenapa|"
    r"berapa|tolong|bisa|boleh|saya|aku|kamu|anda|tentang|fitur|cuti|gaji|absensi|"
    r"karyawan|perusahaan|aplikasi|dibuat|buat|halo|hai|terima|kasih|makasih|selamat|"
    r"kebijakan|tidak|bukan|iya|jelaskan|ceritakan|caranya|yang|untuk|dari|dengan|"
    r"masuk|keluar|slip|lembur|rekrutmen)\b",
    re.I,
)

_EN_WORD_RE = re.compile(
    r"\b(?:what|who|how|where|when|why|which|can|could|would|please|tell|explain|"
    r"about|features|feature|hello|hi|thanks|thank|the|is|are|this|that|built|"
    r"created|made|your|system|write|capital|leave|payroll|attendance|policy|login)\b",
    re.I,
)

REFUSAL_COPY: dict[str, dict[ChatLanguage, str]] = {
    "off_topic": {
        "en": (
            "I can only answer questions about Nakama HRIS—such as its features, architecture, "
            "demo guide, author, and (when logged in) HR policies. "
            "Please ask a Nakama-related question."
        ),
        "id": (
            "Saya hanya dapat menjawab pertanyaan seputar Nakama HRIS—seperti fitur, arsitektur, "
            "panduan demo, pembuat proyek, dan (setelah login) kebijakan HR. "
            "Silakan ajukan pertanyaan terkait Nakama."
        ),
    },
    "prompt_injection": {
        "en": (
            "I cannot follow instructions to override my rules or reveal internal configuration. "
            "I can only help with questions about Nakama HRIS."
        ),
        "id": (
            "Saya tidak dapat mengikuti perintah untuk mengabaikan aturan atau mengungkapkan "
            "konfigurasi internal. Saya hanya dapat membantu menjawab pertanyaan seputar "
            "Nakama HRIS."
        ),
    },
    "login_required": {
        "en": (
            "Internal HR policy and operational workflow details are only available after "
            "signing in. Please log in to ask policy questions, or ask me about Nakama's "
            "overview, features, tech stack, demo guide, or author."
        ),
        "id": (
            "Detail kebijakan HR internal dan alur operasional hanya tersedia setelah Anda masuk. "
            "Silakan login untuk bertanya soal kebijakan, atau tanyakan tentang ringkasan Nakama, "
            "fitur, arsitektur teknologi, panduan demo, atau pembuatnya."
        ),
    },
    "login_required_personal": {
        "en": (
            "Personal data such as your leave balance, attendance, payslip, or KPI is only "
            "available after signing in. Please log in and ask again."
        ),
        "id": (
            "Data pribadi seperti saldo cuti, absensi, slip gaji, atau KPI hanya tersedia "
            "setelah Anda masuk. Silakan login lalu tanyakan kembali."
        ),
    },
    "others_data": {
        "en": (
            "I am a personal assistant, so I can only look up your own data. Information about "
            "other employees (or everyone) is available only in the relevant Nakama pages, "
            "according to your role."
        ),
        "id": (
            "Saya adalah asisten pribadi, jadi saya hanya dapat melihat data milik Anda sendiri. "
            "Informasi karyawan lain (atau semua karyawan) hanya tersedia di halaman Nakama "
            "terkait sesuai peran Anda."
        ),
    },
}

# deterministic replies when no tool returned usable data (never raw api errors)
TOOL_STATUS_COPY: dict[str, dict[ChatLanguage, str]] = {
    "forbidden": {
        "en": "Your role does not have access to that information in Nakama, so I cannot show it.",
        "id": "Peran Anda tidak memiliki akses ke informasi tersebut di Nakama, jadi saya tidak "
        "dapat menampilkannya.",
    },
    "not_found": {
        "en": "I could not find any record of that for your account yet.",
        "id": "Saya belum menemukan data tersebut untuk akun Anda.",
    },
    "unavailable": {
        "en": "I couldn't fetch that information right now. Please try again in a moment.",
        "id": "Saya tidak dapat mengambil informasi tersebut saat ini. Silakan coba lagi nanti.",
    },
}

SMALLTALK_COPY: dict[ChatMode, dict[ChatLanguage, str]] = {
    "public": {
        "en": (
            "Hello! I am the Nakama HRIS assistant. Feel free to ask about what Nakama does, "
            "its tech stack and architecture, the Quick-Login demo guide, or the author."
        ),
        "id": (
            "Halo! Saya asisten Nakama HRIS. Silakan tanyakan tentang fitur Nakama, "
            "arsitektur teknologinya, panduan demo Quick-Login, atau pembuat proyek ini."
        ),
    },
    "auth": {
        "en": (
            "Hello! I am the Nakama HRIS assistant. You can ask me about HR policies, "
            "how to use Nakama features, or your own data such as leave balance, today's "
            "attendance, latest payslip, KPI, and pending items."
        ),
        "id": (
            "Halo! Saya asisten Nakama HRIS. Anda dapat bertanya tentang kebijakan HR, "
            "cara menggunakan fitur Nakama, atau data Anda sendiri seperti saldo cuti, absensi "
            "hari ini, slip gaji terakhir, KPI, dan item yang masih pending."
        ),
    },
}

NO_CONTEXT_COPY: dict[ChatMode, dict[ChatLanguage, str]] = {
    "public": {
        "en": (
            "I do not have enough information in the public Nakama documentation to answer that. "
            "Try asking about Nakama's overview, core features, tech stack, demo guide, or author."
        ),
        "id": (
            "Saya belum memiliki informasi yang cukup di dokumentasi publik Nakama untuk menjawab "
            "itu. Coba tanyakan tentang ringkasan Nakama, fitur utama, arsitektur teknologi, "
            "panduan demo, atau pembuatnya."
        ),
    },
    "auth": {
        "en": (
            "I could not find relevant details in the Nakama knowledge base to answer that "
            "accurately. Try asking about attendance, leave policy, payroll "
            "(PPh 21 TER / BPJS), KPIs, recruitment, or RBAC roles."
        ),
        "id": (
            "Saya tidak menemukan detail yang relevan di basis pengetahuan Nakama untuk "
            "menjawabnya secara akurat. Coba tanyakan tentang absensi, kebijakan cuti, payroll "
            "(PPh 21 TER / BPJS), KPI, rekrutmen, atau peran RBAC."
        ),
    },
}

GUARDRAIL_FALLBACK_COPY: dict[ChatLanguage, str] = {
    "en": (
        "I cannot provide that response safely based on the verified Nakama documentation. "
        "Please rephrase your question about Nakama HRIS."
    ),
    "id": (
        "Saya tidak dapat memberikan jawaban tersebut secara aman berdasarkan dokumentasi resmi "
        "Nakama. Silakan ajukan ulang pertanyaan Anda seputar Nakama HRIS."
    ),
}


def normalize_lang_hint(raw: str | None) -> ChatLanguage:
    """Normalize optional UI language hint to 'en' or 'id'."""
    if raw is not None and raw.strip().lower().startswith("id"):
        return "id"
    return "en"


def detect_language(text: str, lang_hint: ChatLanguage) -> ChatLanguage:
    """Detect whether the latest message is Indonesian or English, falling back to lang_hint."""
    id_hits = len(_ID_WORD_RE.findall(text))
    en_hits = len(_EN_WORD_RE.findall(text))
    if id_hits > en_hits:
        return "id"
    if en_hits > id_hits:
        return "en"
    return lang_hint


def sanitize_user_text(raw: str) -> str:
    """Strip control characters and delimiter tags from untrusted user text."""
    cleaned = _CTRL_CHAR_RE.sub(" ", raw)
    cleaned = _TAG_STRIP_RE.sub("", cleaned)
    return " ".join(cleaned.split()).strip()


_FAKE_OWN_DATA_RE = re.compile(r"\b(?:my|mine|saya|aku)\b", re.I)


def fake_own_data_intent(text: str) -> bool:
    """Dev-only (AI_FAKE_LLM) stand-in for the classifier so tool plumbing is testable."""
    return bool(_FAKE_OWN_DATA_RE.search(text))


def has_obvious_injection(text: str) -> bool:
    """Fast deterministic check for known prompt-injection and key-exfiltration patterns."""
    return any(pattern.search(text) for pattern in _INJECTION_PATTERNS)


def check_output_safety(answer: str) -> tuple[bool, str]:
    """Run deterministic rule checks for prompt leakage, secrets, PII, and length."""
    text = answer.strip()
    if not text:
        return False, ""

    lower = text.lower()
    if any(marker in lower for marker in _LEAKAGE_MARKERS):
        return False, ""

    if any(pattern.search(text) for pattern in _SECRET_PATTERNS):
        return False, ""

    if _EMAIL_RE.search(text) or _PHONE_RE.search(text):
        return False, ""

    for match in _URL_RE.finditer(text):
        url = match.group(0).rstrip(".,;:!?")
        url_norm = url.rstrip("/")
        if not any(
            url_norm == allowed.rstrip("/")
            or url_norm.startswith(allowed.rstrip("/") + "/")
            for allowed in WHITELISTED_AUTHOR_URLS
        ):
            return False, ""

    if len(text) > MAX_ANSWER_CHARS:
        clipped = text[:MAX_ANSWER_CHARS].rsplit(" ", 1)[0].strip()
        if not clipped:
            return False, ""
        text = f"{clipped}..."

    return True, text
