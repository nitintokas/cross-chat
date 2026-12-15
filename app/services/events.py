import json
import logging

from app import redis_client
from app.schemas import MessageOut

logger = logging.getLogger(__name__)


def conv_channel(conversation_id: str) -> str:
    return f"conv:{conversation_id}"


def user_channel(user_id: str) -> str:
    return f"user:{user_id}"


async def publish(channel: str, event: dict) -> None:
    """Publish a live event. The database is the source of truth, so a Redis failure is logged and
    never fails the request that caused it. Clients refetch when they reconnect."""
    try:
        await redis_client.client().publish(channel, json.dumps(event))
    except Exception:
        logger.exception("Could not publish %s event to %s", event.get("type"), channel)


async def message_created(message: MessageOut) -> None:
    await publish(
        conv_channel(message.conversation_id),
        {"type": "message.created", "conversation_id": message.conversation_id, "message": message.model_dump(mode="json")},
    )


async def message_updated(message: MessageOut) -> None:
    await publish(
        conv_channel(message.conversation_id),
        {"type": "message.updated", "conversation_id": message.conversation_id, "message": message.model_dump(mode="json")},
    )


async def membership_changed(user_id: str, conversation_id: str, joined: bool) -> None:
    """Tells that user's open sockets to start or stop listening to the conversation."""
    await publish(
        user_channel(user_id),
        {"type": "membership.changed", "conversation_id": conversation_id, "joined": joined},
    )


async def member_joined(conversation_id: str, user_id: str, username: str) -> None:
    await membership_changed(user_id, conversation_id, True)
    await publish(
        conv_channel(conversation_id),
        {"type": "member.joined", "conversation_id": conversation_id, "user": {"id": user_id, "username": username}},
    )


async def member_left(conversation_id: str, user_id: str, username: str) -> None:
    await publish(
        conv_channel(conversation_id),
        {"type": "member.left", "conversation_id": conversation_id, "user": {"id": user_id, "username": username}},
    )
    await membership_changed(user_id, conversation_id, False)


async def dm_created(conversation_id: str, starter: dict, other_id: str) -> None:
    await membership_changed(starter["id"], conversation_id, True)
    await membership_changed(other_id, conversation_id, True)
    await publish(
        user_channel(other_id),
        {"type": "dm.created", "dm": {"id": conversation_id, "other_user": starter}},
    )


async def session_revoked(user_id: str, sid: str) -> None:
    await publish(user_channel(user_id), {"type": "session.revoked", "sid": sid})


async def read_updated(user_id: str, conversation_id: str) -> None:
    """Tells the user's own sockets (other tabs and browsers) that a conversation was read."""
    await publish(user_channel(user_id), {"type": "read.updated", "conversation_id": conversation_id})
