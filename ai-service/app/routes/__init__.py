"""Internal routes package."""

from app.routes.chat import router as chat_router
from app.routes.cv import router as cv_router
from app.routes.health import router as health_router
from app.routes.rag import router as rag_router

__all__ = ["chat_router", "cv_router", "health_router", "rag_router"]
