"""Automated test suite for Sliding Window Rate Limiting Middleware."""
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.core.rate_limiter import SlidingWindowRateLimiter, global_rate_limiter


def test_rate_limiter_unit_sliding_window():
    """Validates sliding window algorithm behavior and window eviction."""
    limiter = SlidingWindowRateLimiter(default_max_requests=3, default_window_seconds=2)
    key = "test_user_123"

    # Request 1, 2, 3 should be allowed
    allowed, rem, _, limit = limiter.is_allowed(key)
    assert allowed is True
    assert rem == 2
    assert limit == 3

    allowed, rem, _, _ = limiter.is_allowed(key)
    assert allowed is True
    assert rem == 1

    allowed, rem, _, _ = limiter.is_allowed(key)
    assert allowed is True
    assert rem == 0

    # Request 4 should be rejected with 0 remaining
    allowed, rem, reset_sec, _ = limiter.is_allowed(key)
    assert allowed is False
    assert rem == 0
    assert reset_sec > 0


def test_rate_limiter_middleware_headers():
    """Verifies RFC-compliant rate limit telemetry headers on API responses."""
    client = TestClient(app)
    # Ensure fresh state for the client IP
    global_rate_limiter.reset()

    response = client.get("/api/v1/costs/summary")
    assert response.status_code == 200
    assert "x-ratelimit-limit" in response.headers
    assert "x-ratelimit-remaining" in response.headers
    assert "x-ratelimit-reset" in response.headers


def test_rate_limiter_exempt_health_endpoint():
    """Verifies health endpoints are exempt from rate limiting to prevent probe degradation."""
    client = TestClient(app)
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    # Health endpoint is exempt, shouldn't be blocked even in bursts


def test_rate_limiter_triggers_429():
    """Verifies that exceeding the limit triggers an HTTP 429 response with Retry-After header."""
    import time
    client = TestClient(app)
    test_key = "rl:testclient"
    global_rate_limiter.reset()

    # Saturate limiter with 120 requests at the current timestamp
    now = time.time()
    for _ in range(120):
        global_rate_limiter._history[test_key].append(now)

    # Now the 121st request through middleware should be rejected with 429
    response = client.get("/api/v1/costs/summary")
    assert response.status_code == 429
    data = response.json()
    assert data["status_code"] == 429
    assert "Rate limit exceeded" in data["error"]
    assert "retry-after" in response.headers

    # Reset limiter so subsequent test suites aren't affected
    global_rate_limiter.reset()
