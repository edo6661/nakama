"""Development-only RAG search debug route (disabled outside APP_ENV=development)."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.config import Settings, get_settings
from app.deps import verify_service_secret
from app.rag.retriever import retrieve
from app.schemas.rag import RAGChunkItem, RAGSearchRequest, RAGSearchResponse

router = APIRouter(prefix="/v1/rag", tags=["rag"])


def require_development_env(
    settings: Annotated[Settings, Depends(get_settings)],
) -> None:
    """Disable debug RAG search outside development environments."""
    if settings.app_env.strip().lower() != "development":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOT_FOUND", "message": "Not found"},
        )


@router.post(
    "/search",
    response_model=RAGSearchResponse,
    dependencies=[Depends(verify_service_secret), Depends(require_development_env)],
)
async def search_rag(
    payload: RAGSearchRequest,
    audience: Annotated[Literal["public", "auth"] | None, Query()] = None,
) -> RAGSearchResponse:
    """Dev-only vector search endpoint for verifying audience filtering and scores."""
    effective_audience = audience if audience is not None else payload.audience
    chunks = await retrieve(
        payload.query,
        audience_filter=effective_audience,
        k=payload.k,
        min_score=payload.min_score,
    )
    items = [
        RAGChunkItem(
            id=chunk.id,
            doc_id=chunk.doc_id,
            source=chunk.source,
            audience=chunk.audience,
            heading=chunk.heading,
            content=chunk.content,
            score=chunk.score,
        )
        for chunk in chunks
    ]
    return RAGSearchResponse(
        audience=effective_audience,
        count=len(items),
        chunks=items,
    )
