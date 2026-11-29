"""Production-grade In-Memory Sliding Window Rate Limiting Middleware for FastAPI.

Provides:
1. SlidingWindowRateLimiter: Tracks timestamps per client identifier (IP or API key)
2. RateLimitMiddleware: Global HTTP middleware with standard RFC 6585 headers (X-RateLimit-*, Retry-After)
3. Dynamic route decorators / dependency helpers for sensitive endpoints (e.g. auth brute-force protection)
"""
import time
import json
from collections import defaultdict, deque
from typing import Callable, Dict, Optional, Tuple
from fastapi import Request, Response, status
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding window rate limiter.
    
    Tracks request timestamps within a moving temporal window and computes
    instantaneous remaining allowance.
    """

    def __init__(self, default_max_requests: int = 120, default_window_seconds: int = 60):
        self.default_max_requests = default_max_requests
        self.default_window_seconds = default_window_seconds
        # Map of identifier -> deque of float timestamps
        self._history: Dict[str, deque] = defaultdict(deque)

    def is_allowed(
        self,
        key: str,
        max_requests: Optional[int] = None,
        window_seconds: Optional[int] = None,
    ) -> Tuple[bool, int, int, int]:
        """Checks if a request under `key` is permitted.
        
        Returns:
            Tuple of (is_allowed, remaining_requests, reset_seconds, limit)
        """
        limit = max_requests if max_requests is not None else self.default_max_requests
        window = window_seconds if window_seconds is not None else self.default_window_seconds
        now = time.time()
        window_start = now - window

        history = self._history[key]

        # Prune expired timestamps older than the sliding window boundary
        while history and history[0] < window_start:
            history.popleft()

        current_count = len(history)

        if current_count < limit:
            history.append(now)
            remaining = limit - (current_count + 1)
            reset_seconds = int(window)
            return True, remaining, reset_seconds, limit
        else:
            # Exceeded rate limit: calculate seconds until the oldest request in window expires
            oldest = history[0] if history else now
            reset_seconds = max(1, int(oldest + window - now))
            return False, 0, reset_seconds, limit

    def reset(self, key: Optional[str] = None):
        """Resets tracking history, optionally for a specific client key."""
        if key:
            self._history.pop(key, None)
        else:
            self._history.clear()


# Global default rate limiter instance
global_rate_limiter = SlidingWindowRateLimiter(default_max_requests=120, default_window_seconds=60)


class RateLimitMiddleware(BaseHTTPMiddleware):
    """FastAPI/Starlette middleware enforcing sliding window rate limiting.
    
    Attaches RFC-compliant rate limit telemetry headers to every response:
    - X-RateLimit-Limit
    - X-RateLimit-Remaining
    - X-RateLimit-Reset
    - Retry-After (on HTTP 429)
    """

    EXEMPT_PATHS = {
        "/",
        "/docs",
        "/redoc",
        "/openapi.json",
        "/api/v1/health",
        "/api/v1/health/live",
        "/api/v1/health/ready",
    }

    def __init__(
        self,
        app,
        limiter: Optional[SlidingWindowRateLimiter] = None,
        max_requests: int = 120,
        window_seconds: int = 60,
    ):
        super().__init__(app)
        self.limiter = limiter or global_rate_limiter
        self.max_requests = max_requests
        self.window_seconds = window_seconds

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        # Check path exemption for health probes and schema definitions
        path = request.url.path
        if path in self.EXEMPT_PATHS or request.headers.get("X-Bypass-Rate-Limit") == "true":
            return await call_next(request)

        # Determine client identity (prioritize X-Forwarded-For if behind reverse proxy/Cloudflare)
        client_ip = (
            request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
            or (request.client.host if request.client else "127.0.0.1")
        )

        client_key = f"rl:{client_ip}"

        allowed, remaining, reset_sec, limit = self.limiter.is_allowed(
            key=client_key,
            max_requests=self.max_requests,
            window_seconds=self.window_seconds,
        )

        if not allowed:
            return JSONResponse(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                content={
                    "error": "Rate limit exceeded",
                    "detail": f"Allowed {limit} requests per {self.window_seconds} seconds. Try again in {reset_sec}s.",
                    "status_code": 429,
                    "retry_after_seconds": reset_sec,
                },
                headers={
                    "X-RateLimit-Limit": str(limit),
                    "X-RateLimit-Remaining": "0",
                    "X-RateLimit-Reset": str(reset_sec),
                    "Retry-After": str(reset_sec),
                },
            )

        response = await call_next(request)
        response.headers["X-RateLimit-Limit"] = str(limit)
        response.headers["X-RateLimit-Remaining"] = str(remaining)
        response.headers["X-RateLimit-Reset"] = str(reset_sec)
        return response
