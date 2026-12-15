from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pymongo.errors import DuplicateKeyError

from app import redis_client, sessions
from app.config import get_settings
from app.db import users
from app.deps import CurrentUser, current_user
from app.schemas import LoginRequest, SignupRequest, UserMe
from app.services import events
from app.security import hash_password, verify_dummy, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])

INVALID_LOGIN = "Invalid username or password"


def _failure_key(request: Request, username: str) -> str:
    ip = request.client.host if request.client else "unknown"
    return f"loginfail:{ip}:{username}"


async def _ensure_not_throttled(key: str) -> None:
    count = await redis_client.client().get(key)
    if count is not None and int(count) >= get_settings().login_max_failures:
        raise HTTPException(status_code=429, detail="Too many failed login attempts. Try again later")


async def _record_failure(key: str) -> None:
    r = redis_client.client()
    count = await r.incr(key)
    if count == 1:
        await r.expire(key, get_settings().login_fail_window_seconds)


@router.post("/signup", status_code=201, response_model=UserMe)
async def signup(body: SignupRequest, response: Response) -> UserMe:
    doc = {
        "username": body.username,
        "email": body.email,
        "password_hash": await hash_password(body.password),
        "created_at": datetime.now(timezone.utc),
    }
    try:
        result = await users().insert_one(doc)
    except DuplicateKeyError as exc:
        key_pattern = (exc.details or {}).get("keyPattern", {})
        if "email" in key_pattern:
            raise HTTPException(status_code=409, detail="Email is already registered")
        raise HTTPException(status_code=409, detail="Username is already taken")

    user_id = str(result.inserted_id)
    sid = await sessions.create_session(user_id)
    sessions.set_session_cookie(response, sid)
    return UserMe(id=user_id, username=doc["username"], email=doc["email"])


@router.post("/login", response_model=UserMe)
async def login(body: LoginRequest, request: Request, response: Response) -> UserMe:
    failure_key = _failure_key(request, body.username)
    await _ensure_not_throttled(failure_key)

    user = await users().find_one({"username": body.username})
    if user is None:
        await verify_dummy(body.password)
        await _record_failure(failure_key)
        raise HTTPException(status_code=401, detail=INVALID_LOGIN)
    if not await verify_password(user["password_hash"], body.password):
        await _record_failure(failure_key)
        raise HTTPException(status_code=401, detail=INVALID_LOGIN)

    await redis_client.client().delete(failure_key)
    user_id = str(user["_id"])
    sid = await sessions.create_session(user_id)
    sessions.set_session_cookie(response, sid)
    return UserMe(id=user_id, username=user["username"], email=user["email"])


@router.post("/logout", status_code=204)
async def logout(user: CurrentUser = Depends(current_user)) -> Response:
    await sessions.delete_session(user.sid)
    await events.session_revoked(user.id, user.sid)
    response = Response(status_code=204)
    sessions.clear_session_cookie(response)
    return response


@router.get("/me", response_model=UserMe)
async def me(user: CurrentUser = Depends(current_user)) -> UserMe:
    return UserMe(id=user.id, username=user.username, email=user.email)
