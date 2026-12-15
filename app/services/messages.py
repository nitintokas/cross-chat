import re
from datetime import datetime, timezone

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import HTTPException
from pymongo import ReturnDocument

from app.db import conversations, memberships, messages, users
from app.schemas import MentionOut, MessageOut, UserPublic


def utc_now() -> datetime:
    """Current UTC time at millisecond precision, which is what MongoDB stores."""
    now = datetime.now(timezone.utc)
    return now.replace(microsecond=(now.microsecond // 1000) * 1000)


def message_out(doc: dict) -> MessageOut:
    return MessageOut(
        id=str(doc["_id"]),
        conversation_id=str(doc["conversation_id"]),
        seq=doc["seq"],
        author=UserPublic(id=str(doc["author_id"]), username=doc["author_username"]),
        text=doc["text"],
        mentions=[MentionOut(user_id=str(m["user_id"]), username=m["username"]) for m in doc["mentions"]],
        created_at=doc["created_at"],
        updated_at=doc["updated_at"],
        edited=doc["edited"],
    )


def _tag_in_text(username: str, text: str) -> bool:
    pattern = rf"(?<![A-Za-z0-9_])@{re.escape(username)}(?![A-Za-z0-9_])"
    return re.search(pattern, text, re.IGNORECASE) is not None


async def resolve_mentions(conversation: dict, text: str, mention_ids: list[str]) -> list[dict]:
    """Validate the tags on a message and return them as stored. Raises 422 on any invalid tag."""
    if not mention_ids:
        return []
    if conversation["type"] != "channel":
        raise HTTPException(status_code=422, detail="Tags are not available in direct messages")

    ordered_ids: list[ObjectId] = []
    for raw in mention_ids:
        try:
            oid = ObjectId(raw)
        except (InvalidId, TypeError):
            raise HTTPException(status_code=422, detail=f"Unknown user: {raw}")
        if oid not in ordered_ids:
            ordered_ids.append(oid)

    found = {doc["_id"]: doc async for doc in users().find({"_id": {"$in": ordered_ids}}, {"username": 1})}
    for oid in ordered_ids:
        if oid not in found:
            raise HTTPException(status_code=422, detail=f"Unknown user: {oid}")

    member_rows = memberships().find(
        {"conversation_id": conversation["_id"], "user_id": {"$in": ordered_ids}}, {"user_id": 1}
    )
    member_ids = {row["user_id"] async for row in member_rows}

    mentions = []
    for oid in ordered_ids:
        username = found[oid]["username"]
        if oid not in member_ids:
            raise HTTPException(status_code=422, detail=f"{username} is not a member of this channel")
        if not _tag_in_text(username, text):
            raise HTTPException(status_code=422, detail=f"The message text must contain @{username}")
        mentions.append({"user_id": oid, "username": username})
    return mentions


async def create_message(conversation: dict, author_id: str, author_username: str, text: str, mention_ids: list[str]) -> dict:
    mentions = await resolve_mentions(conversation, text, mention_ids)
    updated = await conversations().find_one_and_update(
        {"_id": conversation["_id"]}, {"$inc": {"last_seq": 1}}, return_document=ReturnDocument.AFTER
    )
    now = utc_now()
    doc = {
        "conversation_id": conversation["_id"],
        "seq": updated["last_seq"],
        "author_id": ObjectId(author_id),
        "author_username": author_username,
        "text": text,
        "mentions": mentions,
        "created_at": now,
        "updated_at": now,
        "edited": False,
    }
    result = await messages().insert_one(doc)
    doc["_id"] = result.inserted_id
    return doc


async def edit_message(conversation: dict, message_id: ObjectId, editor_id: str, text: str, mention_ids: list[str]) -> dict:
    existing = await messages().find_one({"_id": message_id, "conversation_id": conversation["_id"]})
    if existing is None:
        raise HTTPException(status_code=404, detail="Message not found")
    if str(existing["author_id"]) != editor_id:
        raise HTTPException(status_code=403, detail="You can only edit your own messages")
    mentions = await resolve_mentions(conversation, text, mention_ids)
    return await messages().find_one_and_update(
        {"_id": message_id},
        {"$set": {"text": text, "mentions": mentions, "updated_at": utc_now(), "edited": True}},
        return_document=ReturnDocument.AFTER,
    )


async def page_messages(conversation: dict, skip: int, limit: int, as_of: int | None) -> tuple[list[dict], int, bool]:
    """Newest-first page of messages. `as_of` fixes the newest message that counts, so messages
    posted while the reader scrolls cannot shift the skip offsets."""
    if as_of is None:
        fresh = await conversations().find_one({"_id": conversation["_id"]}, {"last_seq": 1})
        as_of = fresh["last_seq"]
    cursor = (
        messages()
        .find({"conversation_id": conversation["_id"], "seq": {"$lte": as_of}})
        .sort("seq", -1)
        .skip(skip)
        .limit(limit + 1)
    )
    docs = [doc async for doc in cursor]
    return docs[:limit], as_of, len(docs) > limit
