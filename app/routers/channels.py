import re
from datetime import datetime, timezone

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pymongo.errors import DuplicateKeyError

from app.db import conversations, memberships, users
from app.deps import CurrentUser, current_user, parse_object_id
from app.schemas import ChannelCreate, ChannelList, ChannelOut, UserPublic
from app.services import events, membership

router = APIRouter(prefix="/channels", tags=["channels"])


async def get_channel_or_404(channel_id: str) -> dict:
    channel = await conversations().find_one({"_id": parse_object_id(channel_id), "type": "channel"})
    if channel is None:
        raise HTTPException(status_code=404, detail="Channel not found")
    return channel


@router.get("", response_model=ChannelList)
async def list_channels(user: CurrentUser = Depends(current_user)) -> ChannelList:
    directory = await membership.channel_directory()
    member_ids = set(await membership.member_conversation_ids(user.id))
    unread = await membership.unread_counts(user.id, [ObjectId(i) for i in member_ids])
    joined = [
        ChannelOut(**item, is_member=True, unread_count=unread.get(item["id"], 0))
        for item in directory
        if item["id"] in member_ids
    ]
    others = [ChannelOut(**item, is_member=False) for item in directory if item["id"] not in member_ids]
    return ChannelList(joined=joined, others=others)


@router.post("", status_code=201, response_model=ChannelOut)
async def create_channel(body: ChannelCreate, user: CurrentUser = Depends(current_user)) -> ChannelOut:
    doc = {
        "type": "channel",
        "name": body.name,
        "visibility": "public",
        "created_by": ObjectId(user.id),
        "created_at": datetime.now(timezone.utc),
        "last_seq": 0,
    }
    try:
        result = await conversations().insert_one(doc)
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail="Channel name is already taken")

    await membership.join(result.inserted_id, user.id)
    await membership.invalidate_directory()
    await events.membership_changed(user.id, str(result.inserted_id), True)
    return ChannelOut(id=str(result.inserted_id), name=doc["name"], visibility="public", is_member=True)


@router.get("/{channel_id}", response_model=ChannelOut)
async def get_channel(channel_id: str, user: CurrentUser = Depends(current_user)) -> ChannelOut:
    channel = await get_channel_or_404(channel_id)
    is_member = await membership.is_member(channel["_id"], user.id)
    return ChannelOut(
        id=str(channel["_id"]), name=channel["name"], visibility=channel["visibility"], is_member=is_member
    )


@router.post("/{channel_id}/join", status_code=204)
async def join_channel(channel_id: str, user: CurrentUser = Depends(current_user)) -> Response:
    channel = await get_channel_or_404(channel_id)
    if await membership.join(channel["_id"], user.id):
        await events.member_joined(str(channel["_id"]), user.id, user.username)
    return Response(status_code=204)


@router.post("/{channel_id}/leave", status_code=204)
async def leave_channel(channel_id: str, user: CurrentUser = Depends(current_user)) -> Response:
    channel = await get_channel_or_404(channel_id)
    if await membership.leave(channel["_id"], user.id):
        await events.member_left(str(channel["_id"]), user.id, user.username)
    return Response(status_code=204)


@router.get("/{channel_id}/members", response_model=list[UserPublic])
async def list_members(
    channel_id: str, q: str = Query("", max_length=32), user: CurrentUser = Depends(current_user)
) -> list[UserPublic]:
    """Members by username prefix, for tag suggestions. Members of the channel only."""
    channel = await get_channel_or_404(channel_id)
    await membership.require_member(channel["_id"], user.id)

    prefix = q.strip().lower()
    if prefix:
        candidates = users().find({"username": {"$regex": f"^{re.escape(prefix)}"}}, {"username": 1}).limit(200)
        candidate_ids = [doc["_id"] async for doc in candidates]
        rows = memberships().find({"conversation_id": channel["_id"], "user_id": {"$in": candidate_ids}}, {"user_id": 1})
    else:
        rows = memberships().find({"conversation_id": channel["_id"]}, {"user_id": 1}).limit(200)
    member_ids = [row["user_id"] async for row in rows]

    found = users().find({"_id": {"$in": member_ids}}, {"username": 1}).sort("username", 1).limit(10)
    return [UserPublic(id=str(doc["_id"]), username=doc["username"]) async for doc in found]
