import asyncio
import json
import logging

from fastapi import APIRouter, WebSocket
from starlette.websockets import WebSocketDisconnect, WebSocketState

from app import redis_client, sessions
from app.config import get_settings
from app.deps import origin_is_allowed
from app.services import membership
from app.services.events import conv_channel, user_channel

router = APIRouter(tags=["realtime"])
logger = logging.getLogger(__name__)

POLL_SECONDS = 0.25


async def _drain_client(websocket: WebSocket) -> None:
    """The client sends nothing we act on. Reading lets us notice when it disconnects."""
    try:
        while True:
            message = await websocket.receive()
            if message["type"] == "websocket.disconnect":
                return
    except (WebSocketDisconnect, RuntimeError):
        return


@router.websocket("/ws")
async def live_events(websocket: WebSocket) -> None:
    settings = get_settings()
    if not origin_is_allowed(websocket.headers.get("origin")):
        await websocket.close(code=4403)
        return
    sid = websocket.cookies.get(settings.cookie_name)
    user_id = await sessions.get_session_user_id(sid, refresh=False) if sid else None
    if user_id is None:
        await websocket.close(code=4401)
        return

    await websocket.accept()
    pubsub = redis_client.client().pubsub()
    receiver = asyncio.create_task(_drain_client(websocket))
    own_channel = user_channel(user_id)
    loop = asyncio.get_running_loop()
    next_session_check = loop.time() + settings.ws_session_check_seconds
    try:
        # Subscribe to the user's own channel first, then load memberships, so a join that happens
        # in between is not missed. The server decides what the user may listen to.
        await pubsub.subscribe(own_channel)
        ids = await membership.member_conversation_ids(user_id, use_cache=False)
        if ids:
            await pubsub.subscribe(*[conv_channel(i) for i in ids])

        while not receiver.done():
            message = await pubsub.get_message(ignore_subscribe_messages=True, timeout=POLL_SECONDS)
            if message is not None:
                data = json.loads(message["data"])
                if message["channel"] == own_channel:
                    if data["type"] == "session.revoked":
                        if data["sid"] == sid:
                            await websocket.close(code=4401)
                            return
                        continue
                    if data["type"] == "membership.changed":
                        target = conv_channel(data["conversation_id"])
                        if data["joined"]:
                            await pubsub.subscribe(target)
                        else:
                            await pubsub.unsubscribe(target)
                await websocket.send_text(message["data"])

            if loop.time() >= next_session_check:
                next_session_check = loop.time() + settings.ws_session_check_seconds
                if await sessions.get_session_user_id(sid, refresh=False) is None:
                    await websocket.close(code=4401)
                    return
    except (WebSocketDisconnect, RuntimeError):
        pass
    except Exception:
        logger.exception("WebSocket loop failed")
        if websocket.client_state == WebSocketState.CONNECTED:
            await websocket.close(code=1011)
    finally:
        receiver.cancel()
        try:
            await pubsub.aclose()
        except Exception:
            logger.exception("Could not close pubsub")
