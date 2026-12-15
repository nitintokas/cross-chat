from fastapi import APIRouter, Depends, Response

from app.deps import CurrentUser, current_user
from app.schemas import ReadRequest
from app.services import events, membership
from app.services.conversations import get_accessible_conversation

router = APIRouter(prefix="/conversations/{conversation_id}/read", tags=["unread"])


@router.post("", status_code=204)
async def mark_read(
    conversation_id: str, body: ReadRequest | None = None, user: CurrentUser = Depends(current_user)
) -> Response:
    """Mark the conversation read up to `seq` (default: the latest message). Members only."""
    conversation = await get_accessible_conversation(conversation_id, user.id)
    await membership.mark_read(conversation["_id"], user.id, body.seq if body else None)
    await events.read_updated(user.id, conversation_id)
    return Response(status_code=204)
