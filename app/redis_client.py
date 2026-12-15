import redis.asyncio as aioredis

from app.config import get_settings

_redis: aioredis.Redis | None = None


def connect() -> None:
    global _redis
    _redis = aioredis.from_url(get_settings().redis_url, decode_responses=True)


async def close() -> None:
    global _redis
    if _redis is not None:
        await _redis.aclose()
        _redis = None


def client() -> aioredis.Redis:
    if _redis is None:
        raise RuntimeError("Redis client is not connected")
    return _redis
