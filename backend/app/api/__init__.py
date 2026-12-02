"""API package aggregating versioned REST, SSE, and WebSocket endpoints."""
from app.api.v1.router import api_router
from app.core.auth_deps import get_current_user, require_role
from app.core.security import create_access_token, decode_access_token, sanitize_input

__all__ = [
    "api_router",
    "get_current_user",
    "require_role",
    "create_access_token",
    "decode_access_token",
    "sanitize_input",
]
