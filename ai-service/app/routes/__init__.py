"""Internal routes package."""

from app.routes.cv import router as cv_router
from app.routes.health import router as health_router
from app.routes.rag import router as rag_router

__all__ = ["cv_router", "health_router", "rag_router"]
