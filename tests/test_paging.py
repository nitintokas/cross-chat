import pytest

from tests.helpers import anonymous_request


@pytest.fixture
def room(make_user):
    alice = make_user("alice")
    bob = make_user("bob")
    channel = alice.post("/channels", json={"name": "general"}).json()
    bob.post(f"/channels/{channel['id']}/join")
    return {"alice": alice, "bob": bob, "channel": channel, "path": f"/conversations/{channel['id']}/messages"}


def post_many(room, count, start=1):
    for number in range(start, start + count):
        assert room["alice"].post(room["path"], json={"text": f"message {number}"}).status_code == 201


def seqs(page):
    return [item["seq"] for item in page["items"]]


def test_empty_conversation_returns_an_empty_page(room):
    page = room["alice"].get(room["path"]).json()
    assert page == {"items": [], "as_of": 0, "has_more": False}


def test_messages_are_returned_newest_first_with_a_snapshot_marker(room):
    post_many(room, 5)

    page = room["alice"].get(room["path"]).json()

    assert seqs(page) == [5, 4, 3, 2, 1]
    assert page["as_of"] == 5
    assert page["has_more"] is False
    assert page["items"][0]["text"] == "message 5"


def test_default_page_size_is_used_and_has_more_is_reported(room):
    post_many(room, 32)

    page = room["alice"].get(room["path"]).json()

    assert len(page["items"]) == 30
    assert page["items"][0]["seq"] == 32
    assert page["has_more"] is True


def test_skip_and_limit_walk_through_history_to_the_end(room):
    post_many(room, 7)

    first = room["alice"].get(room["path"], params={"limit": 3}).json()
    second = room["alice"].get(room["path"], params={"limit": 3, "skip": 3, "as_of": first["as_of"]}).json()
    third = room["alice"].get(room["path"], params={"limit": 3, "skip": 6, "as_of": first["as_of"]}).json()

    assert seqs(first) == [7, 6, 5] and first["has_more"] is True
    assert seqs(second) == [4, 3, 2] and second["has_more"] is True
    assert seqs(third) == [1] and third["has_more"] is False


def test_messages_posted_between_page_requests_cause_no_duplicates_or_gaps(room):
    post_many(room, 7)
    first = room["alice"].get(room["path"], params={"limit": 3}).json()

    post_many(room, 2, start=8)  # arrive while the reader scrolls
    second = room["alice"].get(room["path"], params={"limit": 3, "skip": 3, "as_of": first["as_of"]}).json()
    third = room["alice"].get(room["path"], params={"limit": 3, "skip": 6, "as_of": first["as_of"]}).json()

    assert seqs(first) + seqs(second) + seqs(third) == [7, 6, 5, 4, 3, 2, 1]
    # A fresh request without the marker sees the new messages.
    assert seqs(room["alice"].get(room["path"], params={"limit": 3}).json()) == [9, 8, 7]


@pytest.mark.parametrize(
    "params",
    [{"limit": 101}, {"limit": 0}, {"skip": -1}, {"as_of": -1}, {"limit": "abc"}],
)
def test_invalid_paging_parameters_are_rejected(room, params):
    assert room["alice"].get(room["path"], params=params).status_code == 422


def test_limit_of_100_is_accepted(room):
    assert room["alice"].get(room["path"], params={"limit": 100}).status_code == 200


def test_an_edited_message_keeps_its_position_and_is_marked_edited(room):
    post_many(room, 3)
    middle = room["alice"].get(room["path"]).json()["items"][1]
    room["alice"].patch(f"{room['path']}/{middle['id']}", json={"text": "changed"})

    page = room["alice"].get(room["path"]).json()

    assert seqs(page) == [3, 2, 1]
    assert page["items"][1]["text"] == "changed"
    assert page["items"][1]["edited"] is True
    assert page["items"][0]["edited"] is False


def test_reading_requires_login_and_membership(room, make_user, client):
    post_many(room, 1)
    assert anonymous_request(client, "GET", room["path"]).status_code == 401
    carol = make_user("carol")
    assert carol.get(room["path"]).status_code == 403
    assert room["alice"].get("/conversations/not-an-id/messages").status_code == 404


def test_leaver_loses_access_and_sees_full_history_after_rejoining(room):
    post_many(room, 3)
    channel_id = room["channel"]["id"]
    room["bob"].post(f"/channels/{channel_id}/leave")

    assert room["bob"].get(room["path"]).status_code == 403

    room["alice"].post(room["path"], json={"text": "while bob was away"})
    room["bob"].post(f"/channels/{channel_id}/join")
    page = room["bob"].get(room["path"]).json()
    assert seqs(page) == [4, 3, 2, 1]


def test_messages_of_a_leaver_stay_for_the_remaining_members(room):
    room["bob"].post(room["path"], json={"text": "bob was here"})
    room["bob"].post(f"/channels/{room['channel']['id']}/leave")

    page = room["alice"].get(room["path"]).json()

    assert [item["author"]["username"] for item in page["items"]] == ["bob"]


def test_tags_stay_in_the_message_after_the_tagged_user_leaves(room):
    room["alice"].post(room["path"], json={"text": "ping @bob", "mentions": [room["bob"].id]})
    room["bob"].post(f"/channels/{room['channel']['id']}/leave")

    item = room["alice"].get(room["path"]).json()["items"][0]

    assert item["mentions"] == [{"user_id": room["bob"].id, "username": "bob"}]
    assert item["text"] == "ping @bob"
