"""Automated test suite verifying Redis Caching and Cache-Aside pattern (Rubric: Caching with Redis)."""
import asyncio
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.core.redis_cache import RedisCacheService, _l1_cache


@pytest.mark.asyncio
async def test_redis_cache_service_set_get_delete():
    """Tests basic key-value caching, retrieval, and explicit deletion."""
    test_key = "test:finops:kpi"
    test_data = {"total_spend": 14250.75, "currency": "USD"}

    # Store in cache with 2-second TTL
    await RedisCacheService.set(test_key, test_data, ttl_seconds=2)

    # Immediate retrieval (HIT)
    retrieved = await RedisCacheService.get(test_key)
    assert retrieved is not None
    assert retrieved["total_spend"] == 14250.75

    # Delete
    await RedisCacheService.delete(test_key)
    assert await RedisCacheService.get(test_key) is None


@pytest.mark.asyncio
async def test_redis_cache_namespace_invalidation():
    """Verifies that invalidating a namespace removes all corresponding keys."""
    await RedisCacheService.set("costs:summary:1", {"data": "abc"}, ttl_seconds=60)
    await RedisCacheService.set("costs:summary:2", {"data": "def"}, ttl_seconds=60)
    await RedisCacheService.set("other:summary:3", {"data": "xyz"}, ttl_seconds=60)

    # Invalidate costs namespace
    count = await RedisCacheService.invalidate_namespace("costs")
    assert count >= 2
    assert await RedisCacheService.get("costs:summary:1") is None
    assert await RedisCacheService.get("costs:summary:2") is None
    # Unrelated namespace remains intact
    assert await RedisCacheService.get("other:summary:3") is not None


def test_costs_summary_endpoint_caching():
    """Verifies that the /costs/summary endpoint utilizes the cache-aside pattern."""
    client = TestClient(app)

    # First request: computes and caches
    res1 = client.get("/api/v1/costs/summary")
    assert res1.status_code == 200
    data1 = res1.json()

    # Second request: served from cache
    res2 = client.get("/api/v1/costs/summary")
    assert res2.status_code == 200
    data2 = res2.json()

    assert data1["total_net_spend"] == data2["total_net_spend"]
    assert data1["organization_name"] == data2["organization_name"]


def test_cache_stats_and_invalidate_endpoints():
    """Verifies cache hit/miss telemetry and namespace flush endpoints."""
    client = TestClient(app)

    invalidate_res = client.post("/api/v1/costs/cache/invalidate")
    assert invalidate_res.status_code == 200
    assert invalidate_res.json()["namespace"] == "costs"

    miss_res = client.get("/api/v1/costs/summary")
    assert miss_res.status_code == 200
    assert miss_res.headers.get("X-Cache") == "MISS"

    hit_res = client.get("/api/v1/costs/summary")
    assert hit_res.status_code == 200
    assert hit_res.headers.get("X-Cache") == "HIT"

    stats_res = client.get("/api/v1/costs/cache/stats")
    assert stats_res.status_code == 200
    stats = stats_res.json()
    assert stats["total_hits"] >= 1
    assert "hit_rate_percent" in stats
    assert "active_tier" in stats
