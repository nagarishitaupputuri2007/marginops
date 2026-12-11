"""MarginOps Central Application Configuration."""
from pathlib import Path
from typing import List, Union
from pydantic import AnyHttpUrl, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def resolve_data_dir() -> Path:
    """Locates the MarginOps data directory across bare-metal repo and Docker layouts."""
    current = Path(__file__).resolve()
    for parent in current.parents:
        candidate = parent / "data"
        if candidate.is_dir():
            return candidate
    return current.parents[2] / "data"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    # General
    ENVIRONMENT: str = "development"
    DEBUG: bool = True
    APP_NAME: str = "marginops-backend"
    APP_VERSION: str = "0.1.0"
    API_V1_PREFIX: str = "/api/v1"
    SECRET_KEY: str = "marginops_enterprise_jwt_secret_key_2026_acme_cloud_ai_secure"
    HOST: str = "0.0.0.0"
    PORT: int = 8000
    CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
    ]

    # PostgreSQL
    DATABASE_URL: str = ""
    POSTGRES_USER: str = "marginops"
    POSTGRES_PASSWORD: str = "marginops_secret"
    POSTGRES_HOST: str = "localhost"
    POSTGRES_PORT: int = 5432
    POSTGRES_DB: str = "marginops"

    @property
    def async_postgres_url(self) -> str:
        raw_url = (self.DATABASE_URL or "").strip()
        if raw_url:
            if raw_url.startswith("postgres://"):
                raw_url = "postgresql+asyncpg://" + raw_url[len("postgres://") :]
            elif raw_url.startswith("postgresql://"):
                raw_url = "postgresql+asyncpg://" + raw_url[len("postgresql://") :]
            return raw_url.replace("sslmode=", "ssl=")
        return (
            f"postgresql+asyncpg://{self.POSTGRES_USER}:{self.POSTGRES_PASSWORD}@"
            f"{self.POSTGRES_HOST}:{self.POSTGRES_PORT}/{self.POSTGRES_DB}"
        )

    # MongoDB
    MONGODB_URL: str = "mongodb://localhost:27017"
    MONGODB_DB: str = "marginops_telemetry"

    # Redis
    REDIS_URL: str = "redis://localhost:6379/0"

    # Celery
    CELERY_BROKER_URL: str = "redis://localhost:6379/1"
    CELERY_RESULT_BACKEND: str = "redis://localhost:6379/2"

    # External LLM & 3rd-Party Integrations (Optional: graceful deterministic fallback if unset)
    GEMINI_API_KEY: str = ""
    OPENAI_API_KEY: str = ""
    SLACK_WEBHOOK_URL: str = ""
    STRIPE_SECRET_KEY: str = ""
    STRIPE_WEBHOOK_SECRET: str = "whsec_marginops_dev_signing_secret_2026"

    # Commercial SaaS Auth, OAuth2 & GitOps Integrations
    REQUIRE_AUTH: bool = False
    ALLOW_DEMO_AUTH: bool = True
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    GITHUB_CLIENT_ID: str = ""
    GITHUB_CLIENT_SECRET: str = ""
    OAUTH_REDIRECT_URI: str = "https://marginops-ai.vercel.app"
    GITHUB_TOKEN: str = ""
    GITHUB_REMEDIATION_REPO: str = ""
    GITHUB_DEFAULT_BRANCH: str = "main"


settings = Settings()
