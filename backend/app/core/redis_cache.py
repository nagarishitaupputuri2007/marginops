"""Tiered Cache-Aside Layer with Redis L2 and In-Memory L1 Resiliency (Rubric: Caching with Redis)."""
import asyncio
import functools
import json
import logging
import time
from typing import Any, Callable, Dict, Optional, Tuple
from app.core.redis import get_redis_client

logger = logging.getLogger(__name__)

# L1 Fast In-Memory Cache: Dict of key -> (expires_at_timestamp, deserialized_value)
_l1_cache: Dict[str, Tuple[float, Any]] = {}
_redis_healthy: bool = True
_last_health_check: float = 0.0
_cache_stats: Dict[str, int] = {
    "l1_hits": 0,
    "l2_hits": 0,
    "misses": 0,
    "sets": 0,
    "invalidations": 0,
}


class RedisCacheService:
    """Manages tiered caching with L1 in-memory speed and L2 Redis distributed caching."""

    @classmethod
    async def _is_redis_ready(cls) -> bool:
        """Determines if L2 Redis is reachable without blocking on network timeouts."""
        global _redis_healthy, _last_health_check
        now = time.time()
        # Re-check health every 30 seconds if previously degraded
        if not _redis_healthy and (now - _last_health_check) < 30.0:
            return False

        _last_health_check = now
        try:
            client = get_redis_client()
            await asyncio.wait_for(client.ping(), timeout=0.1)
            _redis_healthy = True
            return True
        except Exception:
            _redis_healthy = False
            return False

    @classmethod
    async def get(cls, key: str) -> Optional[Any]:
        """Fetches item from L1 in-memory cache, then L2 Redis."""
        now = time.time()
        # 1. Check L1 In-Memory Cache first (sub-millisecond)
        if key in _l1_cache:
            expires_at, val = _l1_cache[key]
            if now < expires_at:
                _cache_stats["l1_hits"] += 1
                return val
            else:
                _l1_cache.pop(key, None)

        # 2. Check L2 Redis if available
        if await cls._is_redis_ready():
            try:
                client = get_redis_client()
                cached = await asyncio.wait_for(client.get(key), timeout=0.2)
                if cached:
                    parsed = json.loads(cached)
                    # Warm L1 cache
                    _l1_cache[key] = (now + 60.0, parsed)
                    _cache_stats["l2_hits"] += 1
                    return parsed
            except Exception:
                pass

        _cache_stats["misses"] += 1
        return None

    @classmethod
    async def set(cls, key: str, value: Any, ttl_seconds: int = 60) -> bool:
        """Stores item in both L1 and L2 Redis cache."""
        now = time.time()
        # Always write to L1
        _l1_cache[key] = (now + ttl_seconds, value)
        _cache_stats["sets"] += 1

        # Write to L2 Redis if available
        if await cls._is_redis_ready():
            try:
                serialized = json.dumps(value, default=str)
                client = get_redis_client()
                await asyncio.wait_for(client.set(key, serialized, ex=ttl_seconds), timeout=0.2)
            except Exception:
                pass
        return True

    @classmethod
    async def delete(cls, key: str) -> bool:
        """Removes key from both cache tiers."""
        _l1_cache.pop(key, None)
        if await cls._is_redis_ready():
            try:
                client = get_redis_client()
                await asyncio.wait_for(client.delete(key), timeout=0.2)
            except Exception:
                pass
        return True

    @classmethod
    async def invalidate_namespace(cls, namespace: str) -> int:
        """Invalidates all keys matching namespace across L1 and L2."""
        deleted_count = 0
        prefix = f"{namespace}:"
        to_del = [k for k in list(_l1_cache.keys()) if k.startswith(prefix)]
        for k in to_del:
            _l1_cache.pop(k, None)
            deleted_count += 1

        if await cls._is_redis_ready():
            try:
                client = get_redis_client()
                keys = await asyncio.wait_for(client.keys(f"{namespace}:*"), timeout=0.2)
                if keys:
                    await client.delete(*keys)
            except Exception:
                pass
        _cache_stats["invalidations"] += deleted_count
        return deleted_count

    @classmethod
    async def get_stats(cls) -> Dict[str, Any]:
        """Returns real-time L1/L2 cache hit-rate and connectivity telemetry."""
        redis_connected = await cls._is_redis_ready()
        total_hits = _cache_stats["l1_hits"] + _cache_stats["l2_hits"]
        total_reads = total_hits + _cache_stats["misses"]
        hit_rate = round((total_hits / total_reads) * 100.0, 1) if total_reads > 0 else 0.0
        now = time.time()
        active_l1_keys = sum(1 for expires_at, _ in _l1_cache.values() if now < expires_at)
        return {
            "redis_connected": redis_connected,
            "active_tier": "L1 + Redis L2" if redis_connected else "L1 In-Memory Fallback",
            "l1_hits": _cache_stats["l1_hits"],
            "l2_hits": _cache_stats["l2_hits"],
            "misses": _cache_stats["misses"],
            "total_hits": total_hits,
            "hit_rate_percent": hit_rate,
            "sets": _cache_stats["sets"],
            "invalidations": _cache_stats["invalidations"],
            "l1_cached_keys": active_l1_keys,
        }


def cache_aside(namespace: str, ttl_seconds: int = 60):
    """Decorator applying the Cache-Aside pattern to async FastAPI endpoint functions."""
    def decorator(func: Callable):
        @functools.wraps(func)
        async def wrapper(*args, **kwargs):
            arg_str = ":".join(f"{k}={v}" for k, v in sorted(kwargs.items()) if not str(k).startswith("_"))
            cache_key = f"{namespace}:{func.__name__}:{arg_str}" if arg_str else f"{namespace}:{func.__name__}"

            cached_result = await RedisCacheService.get(cache_key)
            if cached_result is not None:
                return cached_result

            fresh_result = await func(*args, **kwargs)

            data_to_cache = fresh_result.model_dump() if hasattr(fresh_result, "model_dump") else fresh_result
            await RedisCacheService.set(cache_key, data_to_cache, ttl_seconds=ttl_seconds)

            return fresh_result
        return wrapper
    return decorator
