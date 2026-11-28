"""Enterprise security module providing password hashing, JWT issuance, and input sanitization."""
import html
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional
import bcrypt
import jwt
from pydantic import BaseModel
from app.core.config import settings

# JWT Configuration
JWT_ALGORITHM = "HS256"
DEFAULT_ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24  # 24 hours


class TokenPayload(BaseModel):
    """Decoded JWT payload data contract."""
    sub: str                   # User UUID string
    email: str
    role: str
    organization_id: str
    exp: datetime
    iat: datetime


def hash_password(password: str) -> str:
    """Hashes a plaintext password using bcrypt with automatic salt generation."""
    pwd_bytes = password.encode("utf-8")
    salt = bcrypt.gensalt(rounds=12)
    hashed = bcrypt.hashpw(pwd_bytes, salt)
    return hashed.decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verifies a plaintext password against a bcrypt-hashed password."""
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8"),
            hashed_password.encode("utf-8"),
        )
    except Exception:
        return False


def create_access_token(
    subject: str,
    email: str,
    role: str,
    organization_id: str,
    expires_delta: Optional[timedelta] = None,
) -> str:
    """Generates an RFC 7519 compliant JSON Web Token (JWT) with user claims."""
    now = datetime.now(timezone.utc)
    if expires_delta:
        expire = now + expires_delta
    else:
        expire = now + timedelta(minutes=DEFAULT_ACCESS_TOKEN_EXPIRE_MINUTES)

    to_encode: Dict[str, Any] = {
        "sub": str(subject),
        "email": email,
        "role": role,
        "organization_id": str(organization_id),
        "iat": now,
        "exp": expire,
    }

    encoded_jwt = jwt.encode(
        to_encode,
        settings.SECRET_KEY,
        algorithm=JWT_ALGORITHM,
    )
    return encoded_jwt


def decode_access_token(token: str) -> Dict[str, Any]:
    """Decodes and cryptographically verifies a JWT token against system SECRET_KEY.
    
    Raises:
        jwt.ExpiredSignatureError: When the token lifetime has elapsed.
        jwt.InvalidTokenError: When the cryptographic signature is tampered or invalid.
    """
    payload = jwt.decode(
        token,
        settings.SECRET_KEY,
        algorithms=[JWT_ALGORITHM],
    )
    return payload


def sanitize_input(user_input: str) -> str:
    """Sanitizes user input to mitigate Cross-Site Scripting (XSS) and injection attacks."""
    if not user_input:
        return ""
    # Strip dangerous HTML tags
    cleaned = re.sub(r"<script.*?>.*?</script>", "", user_input, flags=re.IGNORECASE | re.DOTALL)
    cleaned = re.sub(r"<.*?javascript:.*?>", "", cleaned, flags=re.IGNORECASE | re.DOTALL)
    # HTML-escape special characters
    return html.escape(cleaned.strip())
