"""PostgreSQL Asynchronous Database Module with SQLAlchemy 2.x."""
import asyncio
import logging
import time
from typing import AsyncGenerator, Dict, Any
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy import text
from app.core.config import settings

logger = logging.getLogger(__name__)

# Create asynchronous SQLAlchemy engine
engine = create_async_engine(
    settings.async_postgres_url,
    echo=False,
    pool_timeout=3,
    pool_pre_ping=True,
    connect_args={"timeout": 3.0},
)

# Async session factory
AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autocommit=False,
    autoflush=False,
)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """Dependency that yields an async database session."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()


async def ensure_postgres_schema() -> bool:
    """Creates relational tables idempotently when PostgreSQL is reachable."""
    from app.models import Base

    try:
        async def _create():
            async with engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)

        await asyncio.wait_for(_create(), timeout=5.0)
        return True
    except Exception as exc:
        logger.warning("PostgreSQL schema creation skipped (database unreachable): %s", exc)
        return False


async def check_postgres_health() -> Dict[str, Any]:
    """Tests connectivity to PostgreSQL and returns status with roundtrip latency."""
    start_time = time.perf_counter()
    try:
        async def _ping():
            async with engine.connect() as conn:
                await conn.execute(text("SELECT 1"))

        await asyncio.wait_for(_ping(), timeout=2.5)
        latency = round((time.perf_counter() - start_time) * 1000, 2)
        return {"status": "connected", "latency_ms": latency}
    except Exception as exc:
        return {"status": "unreachable", "error": str(exc)}

