"""FastAPI dependencies for JWT authentication, Multi-Tenant Isolation, and RBAC."""
import uuid
from typing import Callable, List, Optional
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt
from app.core.config import settings
from app.core.security import decode_access_token
from app.models.enums import UserRole
from app.schemas.auth import UserProfileResponse
from app.services.platform_state import PlatformStateService

# Standard Bearer token header scheme
security_bearer = HTTPBearer(auto_error=False)


def _resolve_token_payload(token: str) -> dict:
    try:
        return decode_access_token(token)
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session token has expired. Please authenticate again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token signature.",
            headers={"WWW-Authenticate": "Bearer"},
        )


async def get_optional_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_bearer),
) -> Optional[UserProfileResponse]:
    """Resolves authenticated user when a Bearer token is presented; returns None if absent."""
    if not credentials or not credentials.credentials:
        return None

    payload = _resolve_token_payload(credentials.credentials)
    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed token claims.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = await PlatformStateService.resolve_user_by_id_persistent(user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User associated with token does not exist.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is deactivated.",
        )

    return user


async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_bearer),
) -> UserProfileResponse:
    """Authenticates the incoming request using a cryptographically verified JWT Bearer token."""
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please provide a valid Bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = await get_optional_user(credentials)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please provide a valid Bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


async def get_tenant_state(
    current_user: Optional[UserProfileResponse] = Depends(get_optional_user),
) -> PlatformStateService:
    """Resolves the organization-scoped PlatformStateService for the request.

    When settings.REQUIRE_AUTH is True, unauthenticated requests are rejected with 401.
    When authenticated, every tenant is isolated to its own organization_id state.
    """
    if settings.REQUIRE_AUTH and current_user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required for workspace access.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if current_user is not None:
        return PlatformStateService.for_organization(current_user.organization_id)
    return PlatformStateService.get_instance()


def require_role(allowed_roles: List[UserRole]) -> Callable:
    """Enforces strict Role-Based Access Control (RBAC) requiring authentication."""
    async def role_checker(
        current_user: UserProfileResponse = Depends(get_current_user),
    ) -> UserProfileResponse:
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied. Requires one of the following roles: {[r.value for r in allowed_roles]}",
            )
        return current_user

    return role_checker


def require_mutation_role(allowed_roles: List[UserRole]) -> Callable:
    """Enforces RBAC on workspace mutations whenever authenticated or REQUIRE_AUTH=True."""
    async def mutation_guard(
        current_user: Optional[UserProfileResponse] = Depends(get_optional_user),
    ) -> Optional[UserProfileResponse]:
        if settings.REQUIRE_AUTH and current_user is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required to modify workspace resources.",
                headers={"WWW-Authenticate": "Bearer"},
            )
        if current_user is not None and current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied. Role '{current_user.role.value}' cannot perform this action; requires {[r.value for r in allowed_roles]}",
            )
        return current_user

    return mutation_guard
