import pytest
import redis as redis_lib
from starlette.websockets import WebSocketDisconnect

from app.config import get_settings


@pytest.fixture
def world(make_user):
    alice = make_user("alice")
    bob = make_user("bob")
    carol = make_user("carol")
    general = alice.post("/channels", json={"name": "general"}).json()
    bob.post(f"/channels/{general['id']}/join")
    other = alice.post("/channels", json={"name": "other"}).json()
    carol.post(f"/channels/{other['id']}/join")
    return {"alice": alice, "bob": bob, "carol": carol, "general": general, "other": other}


def say(actor, conversation, text="hello", **extra):
    response = actor.post(f"/conversations/{conversation['id']}/messages", json={"text": text, **extra})
    assert response.status_code == 201, response.text
    return response.json()


def until(ws, event_type, limit=10):
    """Read events until one of the wanted type arrives."""
    for _ in range(limit):
        event = ws.receive_json()
        if event["type"] == event_type:
            return event
    raise AssertionError(f"no {event_type} event within {limit} events")


def test_unauthenticated_or_wrong_origin_handshake_is_refused(world, client):
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/api/ws"):
            pass
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/api/ws", headers={"Cookie": "sid=not-a-session"}):
            pass
    with pytest.raises(WebSocketDisconnect):
        with world["alice"].ws(headers={"Origin": "http://evil.example"}):
            pass


def test_members_receive_created_and_updated_messages(world):
    with world["bob"].ws() as ws:
        sent = say(world["alice"], world["general"], "hello bob")
        created = until(ws, "message.created")
        assert created["conversation_id"] == world["general"]["id"]
        assert created["message"] == sent

        world["alice"].patch(
            f"/conversations/{world['general']['id']}/messages/{sent['id']}", json={"text": "hello again"}
        )
        updated = until(ws, "message.updated")
        assert updated["message"]["text"] == "hello again"
        assert updated["message"]["edited"] is True


def test_non_members_receive_nothing_from_the_channel(world):
    with world["carol"].ws() as ws:
        say(world["alice"], world["general"], "secret")  # carol is not in #general
        say(world["alice"], world["other"], "visible")  # sentinel she may see
        event = until(ws, "message.created")
        assert event["message"]["text"] == "visible"


def test_join_and_leave_events_reach_other_members(world):
    with world["bob"].ws() as ws:
        world["carol"].post(f"/channels/{world['general']['id']}/join")
        joined = until(ws, "member.joined")
        assert joined["conversation_id"] == world["general"]["id"]
        assert joined["user"] == {"id": world["carol"].id, "username": "carol"}

        world["carol"].post(f"/channels/{world['general']['id']}/leave")
        left = until(ws, "member.left")
        assert left["user"] == {"id": world["carol"].id, "username": "carol"}


def test_repeated_join_or_leave_does_not_repeat_events(world):
    with world["bob"].ws() as ws:
        world["carol"].post(f"/channels/{world['general']['id']}/join")
        world["carol"].post(f"/channels/{world['general']['id']}/join")
        say(world["alice"], world["general"], "marker")
        types = [ws.receive_json()["type"] for _ in range(2)]
        assert types == ["member.joined", "message.created"]


def test_a_user_who_joins_starts_receiving_without_reconnecting(world):
    with world["carol"].ws() as ws:
        world["carol"].post(f"/channels/{world['general']['id']}/join")
        changed = until(ws, "membership.changed")
        assert changed == {"type": "membership.changed", "conversation_id": world["general"]["id"], "joined": True}

        say(world["alice"], world["general"], "welcome carol")
        assert until(ws, "message.created")["message"]["text"] == "welcome carol"


def test_a_user_who_leaves_stops_receiving(world):
    random = world["alice"].post("/channels", json={"name": "random"}).json()
    world["bob"].post(f"/channels/{random['id']}/join")
    with world["bob"].ws() as ws:
        world["bob"].post(f"/channels/{world['general']['id']}/leave")
        changed = until(ws, "membership.changed")
        assert changed["joined"] is False

        say(world["alice"], world["general"], "bob should not see this")
        say(world["alice"], random, "sentinel")
        assert until(ws, "message.created")["message"]["text"] == "sentinel"


def test_starting_a_dm_notifies_the_other_user_and_delivers_messages_to_both(world):
    with world["bob"].ws() as bob_ws, world["alice"].ws() as alice_ws:
        dm = world["alice"].post("/dms", json={"user_id": world["bob"].id}).json()

        # On the user's own channel the subscription change is published first, then the notice.
        assert until(bob_ws, "membership.changed")["conversation_id"] == dm["id"]
        created = until(bob_ws, "dm.created")
        assert created["dm"] == {"id": dm["id"], "other_user": {"id": world["alice"].id, "username": "alice"}}
        assert until(alice_ws, "membership.changed")["conversation_id"] == dm["id"]

        say(world["alice"], dm, "private hello")
        assert until(bob_ws, "message.created")["message"]["text"] == "private hello"
        assert until(alice_ws, "message.created")["message"]["text"] == "private hello"


def test_socket_closes_with_4401_after_logout(world):
    with world["bob"].ws() as ws:
        assert world["bob"].post("/auth/logout").status_code == 204
        with pytest.raises(WebSocketDisconnect) as info:
            while True:
                ws.receive_json()
        assert info.value.code == 4401


def test_socket_closes_with_4401_when_the_session_key_disappears(world):
    with world["bob"].ws() as ws:
        r = redis_lib.Redis.from_url(get_settings().redis_url)
        r.delete(f"session:{world['bob'].sid}")
        r.close()
        with pytest.raises(WebSocketDisconnect) as info:
            while True:
                ws.receive_json()
        assert info.value.code == 4401


def test_a_redis_publish_failure_does_not_fail_the_request(world, monkeypatch):
    from app import redis_client

    async def broken_publish(*args, **kwargs):
        raise ConnectionError("redis is down")

    monkeypatch.setattr(redis_client.client(), "publish", broken_publish)

    message = say(world["alice"], world["general"], "still saved")

    page = world["bob"].get(f"/conversations/{world['general']['id']}/messages").json()
    assert [m["id"] for m in page["items"]] == [message["id"]]
