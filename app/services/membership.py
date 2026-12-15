import json
from datetime import datetime, timezone

from bson import ObjectId
from fastapi import HTTPException

from app import redis_client
from app.config import get_settings
from app.db import conversations, memberships, messages


def _memberships_key(user_id: str) -> str:
    return f"cache:memberships:{user_id}"


DIRECTORY_KEY = "cache:channel_directory"


async def invalidate_memberships(user_id: str) -> None:
    await redis_client.client().delete(_memberships_key(user_id))


async def invalidate_directory() -> None:
    await redis_client.client().delete(DIRECTORY_KEY)


async def member_conversation_ids(user_id: str, *, use_cache: bool = True) -> list[str]:
    """Ids of every conversation (channels and DMs) the user belongs to. Cached, rebuilt from Mongo on a miss."""
    r = redis_client.client()
    if use_cache:
        cached = await r.get(_memberships_key(user_id))
        if cached is not None:
            return json.loads(cached)
    cursor = memberships().find({"user_id": ObjectId(user_id)}, {"conversation_id": 1})
    ids = [str(doc["conversation_id"]) async for doc in cursor]
    await r.set(_memberships_key(user_id), json.dumps(ids), ex=get_settings().membership_cache_ttl_seconds)
    return ids


async def channel_directory() -> list[dict]:
    """Every channel (id, name, visibility), sorted by name. Cached, rebuilt from Mongo on a miss."""
    r = redis_client.client()
    cached = await r.get(DIRECTORY_KEY)
    if cached is not None:
        return json.loads(cached)
    cursor = conversations().find({"type": "channel"}, {"name": 1, "visibility": 1})
    docs = [doc async for doc in cursor]
    docs.sort(key=lambda doc: doc["name"].casefold())
    items = [{"id": str(doc["_id"]), "name": doc["name"], "visibility": doc["visibility"]} for doc in docs]
    await r.set(DIRECTORY_KEY, json.dumps(items), ex=get_settings().directory_cache_ttl_seconds)
    return items


async def is_member(conversation_id: ObjectId, user_id: str) -> bool:
    row = await memberships().find_one(
        {"conversation_id": conversation_id, "user_id": ObjectId(user_id)}, {"_id": 1}
    )
    return row is not None


async def require_member(conversation_id: ObjectId, user_id: str) -> None:
    if not await is_member(conversation_id, user_id):
        raise HTTPException(status_code=403, detail="You must join this channel first")


async def join(conversation_id: ObjectId, user_id: str) -> bool:
    """Add the user as a member. Returns True if they were not a member before."""
    # A new member starts with everything up to now counted as read.
    conversation = await conversations().find_one({"_id": conversation_id}, {"last_seq": 1})
    result = await memberships().update_one(
        {"conversation_id": conversation_id, "user_id": ObjectId(user_id)},
        {
            "$setOnInsert": {
                "joined_at": datetime.now(timezone.utc),
                "last_read_seq": conversation["last_seq"] if conversation else 0,
            }
        },
        upsert=True,
    )
    await invalidate_memberships(user_id)
    return result.upserted_id is not None


async def leave(conversation_id: ObjectId, user_id: str) -> bool:
    """Remove the user. Returns True if they were a member."""
    result = await memberships().delete_one(
        {"conversation_id": conversation_id, "user_id": ObjectId(user_id)}
    )
    await invalidate_memberships(user_id)
    return result.deleted_count > 0


UNREAD_CAP = 100


async def mark_read(conversation_id: ObjectId, user_id: str, seq: int | None) -> None:
    """Move the user's read position forward to seq (or to the latest message). Never moves backwards."""
    conversation = await conversations().find_one({"_id": conversation_id}, {"last_seq": 1})
    latest = conversation["last_seq"] if conversation else 0
    target = latest if seq is None else min(seq, latest)
    await memberships().update_one(
        {"conversation_id": conversation_id, "user_id": ObjectId(user_id)},
        {"$max": {"last_read_seq": target}},
    )


async def unread_counts(user_id: str, conversation_ids: list[ObjectId]) -> dict[str, int]:
    """Unread messages per conversation: messages from others after the user's read position, capped.

    A membership without a read position (rows made before this feature) counts as fully read:
    its position is set to the latest message the first time it is looked at.
    """
    me = ObjectId(user_id)
    rows = memberships().find(
        {"user_id": me, "conversation_id": {"$in": conversation_ids}}, {"conversation_id": 1, "last_read_seq": 1}
    )
    counts: dict[str, int] = {}
    async for row in rows:
        read_seq = row.get("last_read_seq")
        if read_seq is None:
            conversation = await conversations().find_one({"_id": row["conversation_id"]}, {"last_seq": 1})
            read_seq = conversation["last_seq"] if conversation else 0
            await memberships().update_one(
                {"_id": row["_id"], "last_read_seq": {"$exists": False}}, {"$set": {"last_read_seq": read_seq}}
            )
        counts[str(row["conversation_id"])] = await messages().count_documents(
            {"conversation_id": row["conversation_id"], "seq": {"$gt": read_seq}, "author_id": {"$ne": me}},
            limit=UNREAD_CAP,
        )
    return counts
