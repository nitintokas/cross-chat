from bson import ObjectId
from fastapi import APIRouter, Depends, Query

from app.config import get_settings
from app.db import conversations, messages, users
from app.deps import CurrentUser, current_user
from app.schemas import SearchConversation, SearchItem, SearchPage, UserPublic
from app.services import membership
from app.services.messages import message_out

router = APIRouter(prefix="/search", tags=["search"])


@router.get("", response_model=SearchPage)
async def search_messages(
    q: str = Query(..., max_length=200),
    skip: int = Query(0, ge=0),
    limit: int = Query(get_settings().page_size_default, ge=1, le=get_settings().page_size_max),
    user: CurrentUser = Depends(current_user),
) -> SearchPage:
    """Whole-word text search over the channels the user has joined and their own direct messages."""
    query = q.strip()
    if not query:
        return SearchPage(items=[], has_more=False)

    conversation_ids = [ObjectId(i) for i in await membership.member_conversation_ids(user.id)]
    if not conversation_ids:
        return SearchPage(items=[], has_more=False)

    cursor = (
        messages()
        .find(
            {"$text": {"$search": query}, "conversation_id": {"$in": conversation_ids}},
            {"score": {"$meta": "textScore"}},
        )
        .sort([("score", {"$meta": "textScore"}), ("created_at", -1)])
        .skip(skip)
        .limit(limit + 1)
    )
    docs = [doc async for doc in cursor]
    has_more = len(docs) > limit
    docs = docs[:limit]

    found = {c["_id"]: c async for c in conversations().find({"_id": {"$in": list({d["conversation_id"] for d in docs})}})}
    me_id = ObjectId(user.id)
    other_ids = [
        next(p for p in c["participant_ids"] if p != me_id) for c in found.values() if c["type"] == "dm"
    ]
    others = {u["_id"]: u async for u in users().find({"_id": {"$in": other_ids}}, {"username": 1})}

    items = []
    for doc in docs:
        conversation = found[doc["conversation_id"]]
        if conversation["type"] == "channel":
            info = SearchConversation(id=str(conversation["_id"]), type="channel", name=conversation["name"], other_user=None)
        else:
            other_id = next(p for p in conversation["participant_ids"] if p != me_id)
            other = others[other_id]
            info = SearchConversation(
                id=str(conversation["_id"]),
                type="dm",
                name=None,
                other_user=UserPublic(id=str(other["_id"]), username=other["username"]),
            )
        items.append(SearchItem(message=message_out(doc), conversation=info))
    return SearchPage(items=items, has_more=has_more)
