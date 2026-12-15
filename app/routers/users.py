import re

from bson import ObjectId
from fastapi import APIRouter, Depends, Query

from app.db import users
from app.deps import CurrentUser, current_user
from app.schemas import UserPublic

router = APIRouter(prefix="/users", tags=["users"])


@router.get("", response_model=list[UserPublic])
async def search_users(
    q: str = Query(..., min_length=1, max_length=32), user: CurrentUser = Depends(current_user)
) -> list[UserPublic]:
    """Username prefix search for starting a direct message. Returns id and username only, never email."""
    prefix = re.escape(q.strip().lower())
    cursor = (
        users()
        .find({"username": {"$regex": f"^{prefix}"}, "_id": {"$ne": ObjectId(user.id)}}, {"username": 1})
        .sort("username", 1)
        .limit(10)
    )
    return [UserPublic(id=str(doc["_id"]), username=doc["username"]) async for doc in cursor]
