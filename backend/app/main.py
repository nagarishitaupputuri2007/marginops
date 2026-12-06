"""MarginOps FastAPI Application Entrypoint."""
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings
from app.core.database import ensure_postgres_schema
from app.core.mongo import close_mongo_client
from app.core.redis import close_redis_client
from app.core.rate_limiter import RateLimitMiddleware
from app.api.v1.endpoints import ssr
from app.api.v1.router import api_router
from app.services.mongo_crud import MongoTelemetryAnnotationService
from app.services.platform_state import PlatformStateService
from app.workers.scheduler import cron_scheduler


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Lifecycle manager handling application startup and graceful shutdown."""
    # Startup actions: ensure relational tables, hydrate Postgres/Mongo if reachable, and start cron loop
    schema_ready = await ensure_postgres_schema()
    state = PlatformStateService.get_instance()
    if schema_ready:
        await state.hydrate_from_postgres()
    await MongoTelemetryAnnotationService.ensure_mongo_seeded(str(state.organization_id))
    cron_scheduler.start(tick_seconds=30.0)
    yield
    # Shutdown actions: stop scheduler and gracefully close asynchronous connection pools
    await cron_scheduler.stop()
    await close_mongo_client()
    await close_redis_client()


app = FastAPI(
    title="MarginOps API",
    description="AI-powered infrastructure cost intelligence and product economics platform",
    version=settings.APP_VERSION,
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)

# Configure Cross-Origin Resource Sharing (CORS)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_origin_regex=r"https://.*\.(onrender\.com|vercel\.app)",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Apply Rate Limiting Middleware (Sliding Window, 120 req/min, HTTP 429 RFC compliant)
app.add_middleware(
    RateLimitMiddleware,
    max_requests=120,
    window_seconds=60,
)

# Mount API Routers and SSR Executive Report
app.include_router(api_router, prefix=settings.API_V1_PREFIX)
app.include_router(ssr.router)


@app.get("/", tags=["Root"])
async def root():
    """Root status endpoint providing API metadata."""
    return {
        "service": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "status": "operational",
        "docs": "/docs",
        "health": f"{settings.API_V1_PREFIX}/health",
    }
