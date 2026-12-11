"""Authentication and identity endpoints with real OAuth2 token exchange & multi-tenant signup."""
import uuid
from typing import Any, Dict, Tuple
from fastapi import APIRouter, Depends, HTTPException, status
import httpx

from app.core.auth_deps import get_current_user
from app.core.config import settings
from app.core.security import create_access_token, sanitize_input, verify_password
from app.models.enums import UserRole
from app.schemas.auth import (
    OAuthLoginRequest,
    TokenResponse,
    UserLoginRequest,
    UserProfileResponse,
    UserRegisterRequest,
)
from app.services.platform_state import PlatformStateService

router = APIRouter(prefix="/auth", tags=["Authentication & Identity"])


async def _exchange_oauth_code(
    provider: str,
    auth_code: str,
    redirect_uri: str,
) -> Tuple[str, str]:
    """Performs real OAuth2 authorization code exchange when provider secrets are configured."""
    async with httpx.AsyncClient(timeout=12.0) as client:
        if provider == "google":
            tok_res = await client.post(
                "https://oauth2.googleapis.com/token",
                data={
                    "code": auth_code,
                    "client_id": settings.GOOGLE_CLIENT_ID,
                    "client_secret": settings.GOOGLE_CLIENT_SECRET,
                    "redirect_uri": redirect_uri,
                    "grant_type": "authorization_code",
                },
            )
            tok_res.raise_for_status()
            access_token = tok_res.json().get("access_token")
            if not access_token:
                raise ValueError("Google OAuth did not return an access_token")

            info_res = await client.get(
                "https://openidconnect.googleapis.com/v1/userinfo",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            info_res.raise_for_status()
            profile_json = info_res.json()
            email = profile_json.get("email")
            name = profile_json.get("name") or "Google Workspace User"
            if not email:
                raise ValueError("Google userinfo payload missing email")
            return email.lower().strip(), name

        # GitHub OAuth2 code exchange
        tok_res = await client.post(
            "https://github.com/login/oauth/access_token",
            headers={"Accept": "application/json"},
            data={
                "client_id": settings.GITHUB_CLIENT_ID,
                "client_secret": settings.GITHUB_CLIENT_SECRET,
                "code": auth_code,
                "redirect_uri": redirect_uri,
            },
        )
        tok_res.raise_for_status()
        access_token = tok_res.json().get("access_token")
        if not access_token:
            raise ValueError("GitHub OAuth did not return an access_token")

        user_res = await client.get(
            "https://api.github.com/user",
            headers={"Authorization": f"Bearer {access_token}", "Accept": "application/json"},
        )
        user_res.raise_for_status()
        u_json = user_res.json()
        email = u_json.get("email")
        if not email:
            emails_res = await client.get(
                "https://api.github.com/user/emails",
                headers={"Authorization": f"Bearer {access_token}", "Accept": "application/json"},
            )
            if emails_res.status_code == 200:
                primary = next((e for e in emails_res.json() if e.get("primary")), None)
                if primary:
                    email = primary.get("email")
        if not email:
            login_handle = u_json.get("login", "user")
            email = f"{login_handle}@users.noreply.github.com"
        name = u_json.get("name") or u_json.get("login") or "GitHub Enterprise User"
        return email.lower().strip(), name


@router.post("/login", response_model=TokenResponse)
async def login(credentials: UserLoginRequest) -> TokenResponse:
    """Authenticates corporate user credentials and issues a cryptographically signed JWT."""
    clean_email = sanitize_input(credentials.email.lower().strip())

    user = await PlatformStateService.find_user_by_email_persistent(clean_email)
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
    """Registers a new corporate user and provisions an isolated workspace when organization_name is given."""
    state = PlatformStateService.get_instance()
    clean_email = sanitize_input(payload.email.lower().strip())
    clean_name = sanitize_input(payload.full_name.strip())

    if await PlatformStateService.find_user_by_email_persistent(clean_email):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with this email address already exists.",
        )

    target_org_id = payload.organization_id
    clean_org_name = sanitize_input(payload.organization_name.strip()) if payload.organization_name else None
    if target_org_id is None and clean_org_name:
        target_org_id = uuid.uuid4()

    user = await state.register_user_persistent(
        email=clean_email,
        password=payload.password,
        full_name=clean_name,
        role=payload.role,
        organization_id=target_org_id,
        organization_name=clean_org_name,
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


@router.get("/oauth/providers", response_model=Dict[str, Any])
async def get_oauth_providers() -> Dict[str, Any]:
    """Enumerates supported 3rd-party OAuth federated identity providers (Google & GitHub)."""
    return {
        "providers": [
            {
                "id": "google",
                "name": "Google Workspace SSO",
                "enabled": True,
                "configured": bool(settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET),
                "auth_url": "https://accounts.google.com/o/oauth2/v2/auth",
            },
            {
                "id": "github",
                "name": "GitHub Enterprise SSO",
                "enabled": True,
                "configured": bool(settings.GITHUB_CLIENT_ID and settings.GITHUB_CLIENT_SECRET),
                "auth_url": "https://github.com/login/oauth/authorize",
            },
        ]
    }


@router.post("/oauth/login", response_model=TokenResponse)
async def oauth_login(payload: OAuthLoginRequest) -> TokenResponse:
    """Authenticates via 3rd-party OAuth (Google/GitHub) using real code exchange when configured."""
    state = PlatformStateService.get_instance()
    provider = payload.provider.lower().strip()
    if provider not in ("google", "github"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported OAuth provider: '{payload.provider}'. Supported: google, github",
        )

    has_live_creds = (
        (provider == "google" and settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET)
        or (provider == "github" and settings.GITHUB_CLIENT_ID and settings.GITHUB_CLIENT_SECRET)
    )

    if has_live_creds and not payload.auth_code.startswith("demo_"):
        try:
            federated_email, federated_name = await _exchange_oauth_code(
                provider=provider,
                auth_code=payload.auth_code,
                redirect_uri=payload.redirect_uri or settings.OAUTH_REDIRECT_URI,
            )
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=f"OAuth token exchange failed for {provider}: {exc}",
            )
    elif settings.ALLOW_DEMO_AUTH:
        federated_email = f"oauth-{payload.auth_code[:8].lower()}@{provider}.corporate.com"
        federated_name = f"{provider.capitalize()} Federated User"
    else:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail=f"Live OAuth credentials for '{provider}' are not configured and demo auth is disabled.",
        )

    user = await PlatformStateService.find_user_by_email_persistent(federated_email)
    if not user:
        user = await state.register_user_persistent(
            email=federated_email,
            password="oauth-federated-managed-key",
            full_name=federated_name,
            role=UserRole.FINOPS_ENGINEER,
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

    token = create_access_token(
        subject=str(profile.id),
        email=profile.email,
        role=profile.role.value,
        organization_id=str(profile.organization_id),
    )

    return TokenResponse(
        access_token=token,
        token_type="bearer",
        expires_in_seconds=60 * 60 * 24,
        user=profile,
    )
