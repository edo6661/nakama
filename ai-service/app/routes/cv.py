"""Internal CV extraction route."""

from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, UploadFile

from app.config import Settings, get_settings
from app.deps import verify_service_secret
from app.llm import GeminiService, get_gemini_service
from app.schemas.cv import CVExtractResponse
from app.services.cv_extractor import MAX_CV_BYTES, CVTooLargeError, extract_cv_profile

router = APIRouter(prefix="/v1/cv", tags=["cv"])


@router.post(
    "/extract",
    response_model=CVExtractResponse,
    dependencies=[Depends(verify_service_secret)],
)
async def extract_cv(
    settings: Annotated[Settings, Depends(get_settings)],
    service: Annotated[GeminiService, Depends(get_gemini_service)],
    file: Annotated[UploadFile, File(...)],
    lang: Annotated[str, Form()] = "en",
) -> CVExtractResponse:
    """Extract a normalized candidate profile from an uploaded PDF or DOCX CV."""
    chunks: list[bytes] = []
    total_read = 0
    chunk_size = 256 * 1024
    try:
        while True:
            chunk = await file.read(chunk_size)
            if not chunk:
                break
            total_read += len(chunk)
            if total_read > MAX_CV_BYTES:
                raise CVTooLargeError("Uploaded CV exceeds 5 MB limit", status_code=413)
            chunks.append(chunk)
    finally:
        await file.close()

    raw_bytes = b"".join(chunks)
    return await extract_cv_profile(
        service,
        settings,
        raw_bytes,
        filename=file.filename,
        content_type=file.content_type,
        lang=lang,
    )
