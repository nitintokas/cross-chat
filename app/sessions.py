import secrets

from fastapi import Response

from app import redis_client
from app.config import get_settings


def _key(sid: str) -> str:
    return f"session:{sid}"


async def create_session(user_id: str) -> str:
    sid = secrets.token_urlsafe(32)
    await redis_client.client().set(_key(sid), user_id, ex=get_settings().session_idle_ttl_seconds)
    return sid


async def get_session_user_id(sid: str, *, refresh: bool = True) -> str | None:
    """Return the user id for a session. Reading refreshes the idle timer unless refresh=False."""
    r = redis_client.client()
    if refresh:
        return await r.getex(_key(sid), ex=get_settings().session_idle_ttl_seconds)
    return await r.get(_key(sid))


async def delete_session(sid: str) -> None:
    await redis_client.client().delete(_key(sid))


def set_session_cookie(response: Response, sid: str) -> None:
    settings = get_settings()
    response.set_cookie(
        settings.cookie_name,
        sid,
        max_age=settings.session_idle_ttl_seconds,
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(
        settings.cookie_name,
        path="/",
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
    )
