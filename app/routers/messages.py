from fastapi import APIRouter, Depends, Query

from app.config import get_settings

from app.deps import CurrentUser, current_user, parse_object_id
from app.schemas import MessageIn, MessageOut, MessagePage
from app.services import events
from app.services import messages as message_service
from app.services.conversations import get_accessible_conversation

router = APIRouter(prefix="/conversations/{conversation_id}/messages", tags=["messages"])


@router.get("", response_model=MessagePage)
async def list_messages(
    conversation_id: str,
    skip: int = Query(0, ge=0),
    limit: int = Query(get_settings().page_size_default, ge=1, le=get_settings().page_size_max),
    as_of: int | None = Query(None, ge=0),
    user: CurrentUser = Depends(current_user),
) -> MessagePage:
    conversation = await get_accessible_conversation(conversation_id, user.id)
    docs, snapshot, has_more = await message_service.page_messages(conversation, skip, limit, as_of)
    return MessagePage(items=[message_service.message_out(d) for d in docs], as_of=snapshot, has_more=has_more)


@router.post("", status_code=201, response_model=MessageOut)
async def post_message(
    conversation_id: str, body: MessageIn, user: CurrentUser = Depends(current_user)
) -> MessageOut:
    conversation = await get_accessible_conversation(conversation_id, user.id)
    doc = await message_service.create_message(conversation, user.id, user.username, body.text, body.mentions)
    message = message_service.message_out(doc)
    await events.message_created(message)
    return message


@router.patch("/{message_id}", response_model=MessageOut)
async def edit_message(
    conversation_id: str, message_id: str, body: MessageIn, user: CurrentUser = Depends(current_user)
) -> MessageOut:
    conversation = await get_accessible_conversation(conversation_id, user.id)
    doc = await message_service.edit_message(
        conversation, parse_object_id(message_id, "Message not found"), user.id, body.text, body.mentions
    )
    message = message_service.message_out(doc)
    await events.message_updated(message)
    return message
