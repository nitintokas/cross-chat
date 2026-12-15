from dataclasses import dataclass

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import HTTPException, Request, Response

from app import sessions
from app.config import get_settings
from app.db import users


@dataclass(frozen=True)
class CurrentUser:
    id: str
    username: str
    email: str
    sid: str


UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


def origin_is_allowed(origin: str | None) -> bool:
    """A missing Origin is allowed (non-browser clients). A present Origin must be on the list."""
    return origin is None or origin in get_settings().origins


async def verify_origin(request: Request) -> None:
    if request.method in UNSAFE_METHODS and not origin_is_allowed(request.headers.get("origin")):
        raise HTTPException(status_code=403, detail="Origin not allowed")


def parse_object_id(value: str, detail: str = "Not found") -> ObjectId:
    try:
        return ObjectId(value)
    except (InvalidId, TypeError):
        raise HTTPException(status_code=404, detail=detail)


async def current_user(request: Request, response: Response) -> CurrentUser:
    sid = request.cookies.get(get_settings().cookie_name)
    if not sid:
        raise HTTPException(status_code=401, detail="Not authenticated")
    user_id = await sessions.get_session_user_id(sid)
    if user_id is None:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        user = await users().find_one({"_id": ObjectId(user_id)})
    except InvalidId:
        user = None
    if user is None:
        raise HTTPException(status_code=401, detail="Not authenticated")
    sessions.set_session_cookie(response, sid)
    return CurrentUser(id=str(user["_id"]), username=user["username"], email=user["email"], sid=sid)
