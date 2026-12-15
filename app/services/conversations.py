from fastapi import HTTPException

from app.db import conversations
from app.deps import parse_object_id
from app.services.membership import is_member


async def get_accessible_conversation(conversation_id: str, user_id: str) -> dict:
    """Return the conversation if the user is a member.

    Non-members of a channel get 403 (the channel is listed, they must join first).
    Non-participants of a direct conversation get 404, so its existence is not revealed.
    """
    oid = parse_object_id(conversation_id, "Conversation not found")
    conversation = await conversations().find_one({"_id": oid})
    if conversation is None:
        raise HTTPException(status_code=404, detail="Conversation not found")
    if await is_member(oid, user_id):
        return conversation
    if conversation["type"] == "channel":
        raise HTTPException(status_code=403, detail="You must join this channel first")
    raise HTTPException(status_code=404, detail="Conversation not found")
