from pymongo import AsyncMongoClient
from pymongo.asynchronous.collection import AsyncCollection
from pymongo.asynchronous.database import AsyncDatabase

from app.config import get_settings

_client: AsyncMongoClient | None = None


def connect() -> None:
    global _client
    settings = get_settings()
    _client = AsyncMongoClient(settings.mongo_url, tz_aware=True)


async def close() -> None:
    global _client
    if _client is not None:
        await _client.close()
        _client = None


def database() -> AsyncDatabase:
    if _client is None:
        raise RuntimeError("Mongo client is not connected")
    return _client[get_settings().mongo_db]


def users() -> AsyncCollection:
    return database()["users"]


def conversations() -> AsyncCollection:
    return database()["conversations"]


def memberships() -> AsyncCollection:
    return database()["memberships"]


def messages() -> AsyncCollection:
    return database()["messages"]


async def ensure_indexes() -> None:
    """Create all indexes. Safe to call on every startup."""
    await users().create_index("username", unique=True)
    await users().create_index("email", unique=True)

    # Channel names are stored as typed. The collation makes "Design" and "design" the same name.
    await conversations().create_index(
        "name",
        name="channel_name_unique",
        unique=True,
        partialFilterExpression={"type": "channel"},
        collation={"locale": "en", "strength": 2},
    )
    await conversations().create_index(
        "pair_key", unique=True, partialFilterExpression={"type": "dm"}
    )

    await memberships().create_index([("conversation_id", 1), ("user_id", 1)], unique=True)
    await memberships().create_index("user_id")
    await messages().create_index([("conversation_id", 1), ("seq", -1)], unique=True)
    await messages().create_index([("text", "text")], name="message_text")
