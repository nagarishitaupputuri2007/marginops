"""Authentication and identity endpoints."""
from typing import Any, Dict
from fastapi import APIRouter, Depends, HTTPException, status
from app.core.auth_deps import get_current_user
from app.core.security import create_access_token, sanitize_input, verify_password
from app.schemas.auth import TokenResponse, UserLoginRequest, UserProfileResponse, UserRegisterRequest
from app.services.platform_state import PlatformStateService

router = APIRouter(prefix="/auth", tags=["Authentication & Identity"])


@router.post("/login", response_model=TokenResponse)
async def login(credentials: UserLoginRequest) -> TokenResponse:
    """Authenticates corporate user credentials and issues a cryptographically signed JWT."""
    state = PlatformStateService.get_instance()
    clean_email = sanitize_input(credentials.email.lower().strip())
    
    user = state.get_user_by_email(clean_email)
    if not user or not verify_password(credentials.password, user["hashed_password"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid corporate email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user["is_active"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive. Contact FinOps administrator.",
        )

    profile = UserProfileResponse(
        id=user["id"],
        email=user["email"],
        full_name=user["full_name"],
        role=user["role"],
        organization_id=user["organization_id"],
        is_active=user["is_active"],
        created_at=user["created_at"],
    )

    access_token = create_access_token(
        subject=str(profile.id),
        email=profile.email,
        role=profile.role.value,
        organization_id=str(profile.organization_id),
    )

    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        expires_in_seconds=60 * 60 * 24,  # 24 hours
        user=profile,
    )


@router.post("/register", response_model=UserProfileResponse, status_code=status.HTTP_201_CREATED)
async def register(payload: UserRegisterRequest) -> UserProfileResponse:
    """Registers a new corporate user under the tenant organization."""
    state = PlatformStateService.get_instance()
    clean_email = sanitize_input(payload.email.lower().strip())
    clean_name = sanitize_input(payload.full_name.strip())

    if state.get_user_by_email(clean_email):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with this email address already exists.",
        )

    user = state.register_user(
        email=clean_email,
        password=payload.password,
        full_name=clean_name,
        role=payload.role,
        organization_id=payload.organization_id,
    )

    return UserProfileResponse(
        id=user["id"],
        email=user["email"],
        full_name=user["full_name"],
        role=user["role"],
        organization_id=user["organization_id"],
        is_active=user["is_active"],
        created_at=user["created_at"],
    )


@router.get("/me", response_model=UserProfileResponse)
async def get_my_profile(
    current_user: UserProfileResponse = Depends(get_current_user),
) -> UserProfileResponse:
    """Retrieves authenticated user profile and active permissions from Bearer token."""
    return current_user
