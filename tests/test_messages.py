import time
from datetime import datetime

import pytest

from app.config import get_settings
from tests.helpers import anonymous_request


def when(value: str) -> datetime:
    return datetime.fromisoformat(value)


@pytest.fixture
def room(make_user):
    """alice and bob are both members of #general."""
    alice = make_user("alice")
    bob = make_user("bob")
    channel = alice.post("/channels", json={"name": "general"}).json()
    bob.post(f"/channels/{channel['id']}/join")
    return {"alice": alice, "bob": bob, "channel": channel, "path": f"/conversations/{channel['id']}/messages"}


def post(actor, room, text="hello", **extra):
    return actor.post(room["path"], json={"text": text, **extra})


def test_member_posts_a_message_with_equal_created_and_updated_dates(room):
    response = post(room["alice"], room)

    assert response.status_code == 201
    body = response.json()
    assert body["text"] == "hello"
    assert body["author"] == {"id": room["alice"].id, "username": "alice"}
    assert body["created_at"] == body["updated_at"]
    assert body["edited"] is False
    assert body["mentions"] == []
    assert body["conversation_id"] == room["channel"]["id"]


def test_seq_increases_by_one_per_message(room):
    first = post(room["alice"], room).json()
    second = post(room["bob"], room, "hi").json()
    third = post(room["alice"], room, "again").json()

    assert [first["seq"], second["seq"], third["seq"]] == [1, 2, 3]


def test_non_member_cannot_post_and_leaver_cannot_post(room, make_user):
    carol = make_user("carol")
    assert post(carol, room).status_code == 403

    room["bob"].post(f"/channels/{room['channel']['id']}/leave")
    assert post(room["bob"], room).status_code == 403


def test_posting_requires_login_and_a_known_conversation(room, client):
    assert anonymous_request(client, "POST", room["path"], json={"text": "hi"}).status_code == 401
    assert room["alice"].post("/conversations/not-an-id/messages", json={"text": "hi"}).status_code == 404
    assert room["alice"].post("/conversations/64b64b64b64b64b64b64b64b/messages", json={"text": "hi"}).status_code == 404


@pytest.mark.parametrize("text", ["", "   ", "\n\t  \n"])
def test_empty_and_whitespace_only_messages_are_rejected(room, text):
    assert post(room["alice"], room, text).status_code == 422


def test_message_over_the_limit_is_rejected_and_the_limit_is_accepted(room):
    limit = get_settings().message_max_length
    assert limit == 4000
    assert post(room["alice"], room, "x" * limit).status_code == 201
    assert post(room["alice"], room, "x" * (limit + 1)).status_code == 422


def test_trailing_whitespace_is_dropped_but_leading_whitespace_is_kept(room):
    body = post(room["alice"], room, "    indented code   \n").json()
    assert body["text"] == "    indented code"


def test_config_exposes_the_limits_without_login(client):
    response = anonymous_request(client, "GET", "/config")
    settings = get_settings()
    assert response.status_code == 200
    assert response.json() == {
        "message_max_length": settings.message_max_length,
        "page_size_default": settings.page_size_default,
        "page_size_max": settings.page_size_max,
    }


def edit(actor, room, message, text="edited", **extra):
    return actor.patch(f"{room['path']}/{message['id']}", json={"text": text, **extra})


def test_author_edits_text_and_updated_date_but_not_created_date_or_position(room):
    message = post(room["alice"], room).json()
    time.sleep(0.01)

    response = edit(room["alice"], room, message, "hello, edited")

    assert response.status_code == 200
    body = response.json()
    assert body["text"] == "hello, edited"
    assert body["edited"] is True
    assert body["created_at"] == message["created_at"]
    assert body["seq"] == message["seq"]
    assert body["id"] == message["id"]
    assert when(body["updated_at"]) > when(message["created_at"])


def test_other_users_cannot_edit_a_message(room, make_user):
    message = post(room["alice"], room).json()
    assert edit(room["bob"], room, message).status_code == 403
    carol = make_user("carol")
    assert edit(carol, room, message).status_code == 403


def test_a_user_who_left_cannot_edit_their_message(room):
    message = post(room["bob"], room).json()
    room["bob"].post(f"/channels/{room['channel']['id']}/leave")
    assert edit(room["bob"], room, message).status_code == 403


def test_edit_validates_text_and_finds_the_message(room):
    message = post(room["alice"], room).json()
    assert edit(room["alice"], room, message, "   ").status_code == 422
    assert edit(room["alice"], room, message, "x" * 4001).status_code == 422
    assert room["alice"].patch(f"{room['path']}/64b64b64b64b64b64b64b64b", json={"text": "x"}).status_code == 404
    assert room["alice"].patch(f"{room['path']}/not-an-id", json={"text": "x"}).status_code == 404


def test_a_message_cannot_be_edited_through_another_conversation(room):
    message = post(room["alice"], room).json()
    other = room["alice"].post("/channels", json={"name": "random"}).json()
    response = room["alice"].patch(f"/conversations/{other['id']}/messages/{message['id']}", json={"text": "x"})
    assert response.status_code == 404


def test_tagging_a_channel_member_is_stored_with_the_message(room):
    response = post(room["alice"], room, "hey @bob look", mentions=[room["bob"].id])

    assert response.status_code == 201
    assert response.json()["mentions"] == [{"user_id": room["bob"].id, "username": "bob"}]


def test_tag_must_be_a_member_of_the_channel(room, make_user):
    carol = make_user("carol")  # exists, but did not join
    response = post(room["alice"], room, "hey @carol", mentions=[carol.id])
    assert response.status_code == 422
    assert "member" in str(response.json()["detail"]).lower()


@pytest.mark.parametrize("bad_id", ["not-an-id", "64b64b64b64b64b64b64b64b"])
def test_tag_must_be_an_existing_user(room, bad_id):
    assert post(room["alice"], room, "hey @ghost", mentions=[bad_id]).status_code == 422


def test_tag_must_appear_in_the_text(room):
    response = post(room["alice"], room, "no tag typed here", mentions=[room["bob"].id])
    assert response.status_code == 422


def test_a_prefix_of_another_name_does_not_satisfy_the_tag(room):
    assert post(room["alice"], room, "hey @bobby", mentions=[room["bob"].id]).status_code == 422


def test_duplicate_tags_are_stored_once(room):
    body = post(room["alice"], room, "@bob @bob", mentions=[room["bob"].id, room["bob"].id]).json()
    assert body["mentions"] == [{"user_id": room["bob"].id, "username": "bob"}]


def test_edit_can_add_and_remove_tags(room):
    message = post(room["alice"], room, "plain").json()

    added = edit(room["alice"], room, message, "now @bob", mentions=[room["bob"].id]).json()
    assert added["mentions"] == [{"user_id": room["bob"].id, "username": "bob"}]

    removed = edit(room["alice"], room, message, "plain again").json()
    assert removed["mentions"] == []


def test_channel_members_endpoint_lists_members_only_for_members(room, make_user):
    carol = make_user("carol")
    channel_id = room["channel"]["id"]

    assert carol.get(f"/channels/{channel_id}/members").status_code == 403

    members = room["alice"].get(f"/channels/{channel_id}/members").json()
    assert sorted(m["username"] for m in members) == ["alice", "bob"]
    assert all(set(m) == {"id", "username"} for m in members)

    filtered = room["alice"].get(f"/channels/{channel_id}/members", params={"q": "BO"}).json()
    assert [m["username"] for m in filtered] == ["bob"]
    assert room["alice"].get(f"/channels/{channel_id}/members", params={"q": "car"}).json() == []
