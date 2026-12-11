"""Pydantic schemas for authentication requests, responses, and user profiles."""
import uuid
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field
from app.models.enums import UserRole

EMAIL_REGEX = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


class UserLoginRequest(BaseModel):
    """Credentials payload for JWT access token generation."""
    email: str = Field(..., pattern=EMAIL_REGEX, description="Corporate email address")
    password: str = Field(..., min_length=6, description="Plaintext password")


class UserRegisterRequest(BaseModel):
    """User registration payload."""
    email: str = Field(..., pattern=EMAIL_REGEX, description="Corporate email address")
    password: str = Field(..., min_length=8, description="Strong password (minimum 8 characters)")
    full_name: str = Field(..., min_length=2, description="User full display name")
    role: UserRole = Field(default=UserRole.FINANCE_VIEWER, description="Initial RBAC role")
    organization_id: Optional[uuid.UUID] = Field(default=None, description="Tenant organization UUID")
    organization_name: Optional[str] = Field(
        default=None,
        min_length=2,
        max_length=120,
        description="Optional new workspace name (creates an isolated tenant if organization_id is omitted)",
    )


class UserProfileResponse(BaseModel):
    """Public user identity and permissions contract."""
    id: uuid.UUID
    email: str
    full_name: str
    role: UserRole
    organization_id: uuid.UUID
    is_active: bool
    created_at: Optional[datetime] = None


class TokenResponse(BaseModel):
    """RFC 6749 compliant Bearer token response."""
    access_token: str
    token_type: str = "bearer"
    expires_in_seconds: int
    user: UserProfileResponse


class OAuthLoginRequest(BaseModel):
    """Payload for 3rd-party OAuth login exchange (Google / GitHub)."""
    provider: str = Field(..., description="OAuth provider: 'google' or 'github'")
    auth_code: str = Field(..., min_length=4, description="Authorization code or ID token")
    redirect_uri: Optional[str] = Field(default=None, description="OAuth redirect callback URI")

