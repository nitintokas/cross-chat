from datetime import datetime, timezone

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Response
from pymongo.errors import DuplicateKeyError

from app.db import conversations, users
from app.deps import CurrentUser, current_user, parse_object_id
from app.schemas import DmCreate, DmOut, UserPublic
from app.services import events, membership

router = APIRouter(prefix="/dms", tags=["direct messages"])


def _pair_key(first: ObjectId, second: ObjectId) -> str:
    return ":".join(sorted([str(first), str(second)]))


@router.post("", response_model=DmOut)
async def start_dm(body: DmCreate, response: Response, user: CurrentUser = Depends(current_user)) -> DmOut:
    """Start a one-to-one conversation, or return the existing one. 201 when created, 200 when reused."""
    other_id = parse_object_id(body.user_id, "User not found")
    me_id = ObjectId(user.id)
    if other_id == me_id:
        raise HTTPException(status_code=422, detail="You cannot start a conversation with yourself")
    other = await users().find_one({"_id": other_id}, {"username": 1})
    if other is None:
        raise HTTPException(status_code=404, detail="User not found")

    key = _pair_key(me_id, other_id)
    conversation = await conversations().find_one({"type": "dm", "pair_key": key})
    created = conversation is None
    if created:
        doc = {
            "type": "dm",
            "pair_key": key,
            "participant_ids": [me_id, other_id],
            "created_at": datetime.now(timezone.utc),
            "last_seq": 0,
        }
        try:
            result = await conversations().insert_one(doc)
            doc["_id"] = result.inserted_id
            conversation = doc
        except DuplicateKeyError:  # both users started it at the same moment
            conversation = await conversations().find_one({"type": "dm", "pair_key": key})
            created = False

    for participant in (me_id, other_id):
        await membership.join(conversation["_id"], str(participant))

    if created:
        await events.dm_created(
            str(conversation["_id"]), {"id": user.id, "username": user.username}, str(other_id)
        )
    response.status_code = 201 if created else 200
    return DmOut(id=str(conversation["_id"]), other_user=UserPublic(id=str(other["_id"]), username=other["username"]))


@router.get("", response_model=list[DmOut])
async def list_dms(user: CurrentUser = Depends(current_user)) -> list[DmOut]:
    ids = [ObjectId(i) for i in await membership.member_conversation_ids(user.id)]
    me_id = ObjectId(user.id)
    unread = await membership.unread_counts(user.id, ids)
    items: list[tuple[str, DmOut]] = []
    async for conversation in conversations().find({"_id": {"$in": ids}, "type": "dm"}):
        other_id = next(p for p in conversation["participant_ids"] if p != me_id)
        other = await users().find_one({"_id": other_id}, {"username": 1})
        if other is None:
            continue
        items.append(
            (
                other["username"],
                DmOut(
                    id=str(conversation["_id"]),
                    other_user=UserPublic(id=str(other["_id"]), username=other["username"]),
                    unread_count=unread.get(str(conversation["_id"]), 0),
                ),
            )
        )
    items.sort(key=lambda pair: pair[0])
    return [item for _, item in items]
