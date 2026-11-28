"""Automated tests for Auth & Security, JWT issuance, bcrypt password hashing, and RBAC."""
import uuid
from datetime import timedelta
import jwt
import pytest
from fastapi.testclient import TestClient
from app.core.auth_deps import require_role
from app.core.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    sanitize_input,
    verify_password,
)
from app.main import app
from app.models.enums import UserRole
from app.schemas.auth import UserProfileResponse

client = TestClient(app)


def test_password_hashing_and_verification():
    """Verifies that bcrypt produces secure unique salts and authenticates correctly."""
    password = "SuperSecretPassword2026!"
    hashed_1 = hash_password(password)
    hashed_2 = hash_password(password)

    # Salt uniqueness
    assert hashed_1 != hashed_2
    assert hashed_1.startswith("$2b$")

    # Verification
    assert verify_password(password, hashed_1) is True
    assert verify_password(password, hashed_2) is True
    assert verify_password("WrongPassword!", hashed_1) is False


def test_jwt_issuance_and_decoding():
    """Verifies that RFC 7519 JWT tokens encode claims and decode correctly."""
    user_id = str(uuid.uuid4())
    org_id = str(uuid.uuid4())
    token = create_access_token(
        subject=user_id,
        email="test@acme.com",
        role="FINOPS_ADMIN",
        organization_id=org_id,
    )

    payload = decode_access_token(token)
    assert payload["sub"] == user_id
    assert payload["email"] == "test@acme.com"
    assert payload["role"] == "FINOPS_ADMIN"
    assert payload["organization_id"] == org_id
    assert "exp" in payload


def test_jwt_tampered_token_rejected():
    """Verifies that tampered or forged JWT tokens are strictly rejected."""
    token = create_access_token(
        subject=str(uuid.uuid4()),
        email="hacker@evil.com",
        role="FINOPS_ADMIN",
        organization_id=str(uuid.uuid4()),
    )
    tampered_token = token[:-5] + "AAAAA"

    with pytest.raises(jwt.InvalidTokenError):
        decode_access_token(tampered_token)


def test_jwt_expired_token_rejected():
    """Verifies that expired JWT tokens raise ExpiredSignatureError."""
    token = create_access_token(
        subject=str(uuid.uuid4()),
        email="user@acme.com",
        role="FINOPS_ENGINEER",
        organization_id=str(uuid.uuid4()),
        expires_delta=timedelta(seconds=-10),  # expired 10s ago
    )

    with pytest.raises(jwt.ExpiredSignatureError):
        decode_access_token(token)


def test_input_sanitization():
    """Verifies that input sanitization strips script injections and escapes HTML."""
    raw_input = "<script>alert('XSS')</script>Hello & Welcome"
    cleaned = sanitize_input(raw_input)
    assert "<script>" not in cleaned
    assert "alert('XSS')" not in cleaned
    assert "&amp;" in cleaned


def test_auth_login_success():
    """Verifies that corporate user can authenticate and retrieve a valid Bearer token."""
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "admin@acme.com",
            "password": "FinOpsAdmin2026!",
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"
    assert data["user"]["email"] == "admin@acme.com"
    assert data["user"]["role"] == "FINOPS_ADMIN"


def test_auth_login_invalid_password():
    """Verifies that invalid password returns 401 Unauthorized."""
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "admin@acme.com",
            "password": "IncorrectPassword!",
        },
    )
    assert response.status_code == 401
    assert "Invalid corporate email or password" in response.json()["detail"]


def test_auth_me_endpoint_lifecycle():
    """Verifies authenticated access to /api/v1/auth/me with Bearer token."""
    # 1. Without token -> 401
    unauth_res = client.get("/api/v1/auth/me")
    assert unauth_res.status_code == 401

    # 2. Login to get token
    login_res = client.post(
        "/api/v1/auth/login",
        json={
            "email": "engineer@acme.com",
            "password": "FinOpsEngineer2026!",
        },
    )
    token = login_res.json()["access_token"]

    # 3. Request with Bearer header -> 200
    auth_res = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert auth_res.status_code == 200
    assert auth_res.json()["email"] == "engineer@acme.com"
    assert auth_res.json()["role"] == "FINOPS_ENGINEER"


def test_auth_register_and_login():
    """Verifies self-registration and subsequent login."""
    unique_email = f"newuser_{uuid.uuid4().hex[:6]}@acme.com"
    reg_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": unique_email,
            "password": "ValidStrongPassword2026!",
            "full_name": "Taylor Swift",
            "role": "FINANCE_VIEWER",
        },
    )
    assert reg_res.status_code == 201
    assert reg_res.json()["email"] == unique_email

    # Try duplicate registration -> 409 Conflict
    dup_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": unique_email,
            "password": "ValidStrongPassword2026!",
            "full_name": "Taylor Swift",
        },
    )
    assert dup_res.status_code == 409


@pytest.mark.asyncio
async def test_rbac_dependency_authorization():
    """Verifies that require_role grants admin access and rejects unauthorized roles with 403."""
    admin_user = UserProfileResponse(
        id=uuid.uuid4(),
        email="admin@acme.com",
        full_name="Naga Rishita",
        role=UserRole.FINOPS_ADMIN,
        organization_id=uuid.uuid4(),
        is_active=True,
    )
    viewer_user = UserProfileResponse(
        id=uuid.uuid4(),
        email="viewer@acme.com",
        full_name="Morgan Vance",
        role=UserRole.FINANCE_VIEWER,
        organization_id=uuid.uuid4(),
        is_active=True,
    )

    admin_checker = require_role([UserRole.FINOPS_ADMIN])

    # Admin passes
    result = await admin_checker(current_user=admin_user)
    assert result.role == UserRole.FINOPS_ADMIN

    # Viewer rejected with 403 Forbidden
    with pytest.raises(Exception) as excinfo:
        await admin_checker(current_user=viewer_user)
    assert "403" in str(excinfo.value) or "Access denied" in str(excinfo.value)
