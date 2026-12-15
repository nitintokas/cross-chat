import pymongo
import pytest
from bson import ObjectId

from app.config import get_settings
from tests.test_realtime import until


@pytest.fixture
def world(make_user):
    alice = make_user("alice")
    bob = make_user("bob")
    carol = make_user("carol")
    general = alice.post("/channels", json={"name": "general"}).json()
    bob.post(f"/channels/{general['id']}/join")
    return {"alice": alice, "bob": bob, "carol": carol, "general": general}


def say(actor, conversation, text="hello"):
    response = actor.post(f"/conversations/{conversation['id']}/messages", json={"text": text})
    assert response.status_code == 201, response.text
    return response.json()


def channel_unread(actor, conversation) -> int:
    listing = actor.get("/channels").json()
    for item in listing["joined"] + listing["others"]:
        if item["id"] == conversation["id"]:
            return item["unread_count"]
    raise AssertionError("channel not listed")


def dm_unread(actor, dm) -> int:
    for item in actor.get("/dms").json():
        if item["id"] == dm["id"]:
            return item["unread_count"]
    raise AssertionError("dm not listed")


def read(actor, conversation, **body):
    return actor.post(f"/conversations/{conversation['id']}/read", json=body)


def test_other_users_messages_count_but_own_messages_do_not(world):
    say(world["alice"], world["general"], "one")
    say(world["alice"], world["general"], "two")
    say(world["bob"], world["general"], "three")

    assert channel_unread(world["bob"], world["general"]) == 2
    assert channel_unread(world["alice"], world["general"]) == 1


def test_channels_the_user_has_not_joined_show_zero(world):
    say(world["alice"], world["general"])
    assert channel_unread(world["carol"], world["general"]) == 0


def test_dm_messages_count_for_the_other_participant_only(world):
    dm = world["alice"].post("/dms", json={"user_id": world["bob"].id}).json()
    say(world["alice"], dm, "psst")

    assert dm_unread(world["bob"], dm) == 1
    assert dm_unread(world["alice"], dm) == 0


def test_reading_clears_the_counter_and_new_messages_count_again(world):
    say(world["alice"], world["general"], "one")
    say(world["alice"], world["general"], "two")

    assert read(world["bob"], world["general"]).status_code == 204
    assert channel_unread(world["bob"], world["general"]) == 0

    say(world["alice"], world["general"], "three")
    assert channel_unread(world["bob"], world["general"]) == 1


def test_reading_up_to_a_seq_keeps_later_messages_unread_and_never_moves_backwards(world):
    first = say(world["alice"], world["general"], "one")
    say(world["alice"], world["general"], "two")
    say(world["alice"], world["general"], "three")

    assert read(world["bob"], world["general"], seq=first["seq"]).status_code == 204
    assert channel_unread(world["bob"], world["general"]) == 2
    assert read(world["bob"], world["general"], seq=3).status_code == 204
    assert channel_unread(world["bob"], world["general"]) == 0
    assert read(world["bob"], world["general"], seq=1).status_code == 204
    assert channel_unread(world["bob"], world["general"]) == 0


def test_reading_beyond_the_latest_message_is_clamped(world):
    say(world["alice"], world["general"], "one")
    assert read(world["bob"], world["general"], seq=500).status_code == 204
    say(world["alice"], world["general"], "two")
    assert channel_unread(world["bob"], world["general"]) == 1


def test_a_negative_or_malformed_seq_is_rejected(world):
    assert read(world["bob"], world["general"], seq=-1).status_code == 422
    assert read(world["bob"], world["general"], seq="soon").status_code == 422


def test_marking_read_needs_membership_and_a_real_conversation(world):
    assert read(world["carol"], world["general"]).status_code == 403
    dm = world["alice"].post("/dms", json={"user_id": world["bob"].id}).json()
    assert read(world["carol"], dm).status_code == 404
    assert read(world["alice"], {"id": "not-an-id"}).status_code == 404
    assert read(world["alice"], {"id": str(ObjectId())}).status_code == 404


def test_marking_read_requires_login(client):
    from tests.helpers import anonymous_request

    response = anonymous_request(client, "POST", f"/conversations/{ObjectId()}/read", json={})
    assert response.status_code == 401


def test_reading_does_not_change_another_users_counter(world):
    say(world["alice"], world["general"], "one")
    read(world["bob"], world["general"])
    say(world["bob"], world["general"], "two")
    assert channel_unread(world["alice"], world["general"]) == 1


def test_joining_starts_at_zero_even_with_history(world):
    say(world["alice"], world["general"], "old news")
    world["carol"].post(f"/channels/{world['general']['id']}/join")
    assert channel_unread(world["carol"], world["general"]) == 0
    say(world["alice"], world["general"], "fresh")
    assert channel_unread(world["carol"], world["general"]) == 1


def test_joining_again_while_already_a_member_keeps_the_counter(world):
    say(world["alice"], world["general"], "one")
    world["bob"].post(f"/channels/{world['general']['id']}/join")
    assert channel_unread(world["bob"], world["general"]) == 1


def test_leaving_and_rejoining_starts_at_zero(world):
    say(world["alice"], world["general"], "one")
    world["bob"].post(f"/channels/{world['general']['id']}/leave")
    say(world["alice"], world["general"], "two")
    world["bob"].post(f"/channels/{world['general']['id']}/join")
    assert channel_unread(world["bob"], world["general"]) == 0


def test_a_new_dm_starts_at_zero_for_both_and_the_creator_of_a_channel_too(world):
    dm = world["alice"].post("/dms", json={"user_id": world["bob"].id}).json()
    assert dm_unread(world["alice"], dm) == 0
    assert dm_unread(world["bob"], dm) == 0
    assert channel_unread(world["alice"], world["general"]) == 0


def test_a_membership_without_a_read_position_counts_as_read(world):
    say(world["alice"], world["general"], "one")
    settings = get_settings()
    mongo = pymongo.MongoClient(settings.mongo_url)
    mongo[settings.mongo_db]["memberships"].update_many({}, {"$unset": {"last_read_seq": ""}})
    mongo.close()

    assert channel_unread(world["bob"], world["general"]) == 0
    say(world["alice"], world["general"], "two")
    assert channel_unread(world["bob"], world["general"]) == 1


def test_the_counter_stops_at_one_hundred(world):
    settings = get_settings()
    mongo = pymongo.MongoClient(settings.mongo_url)
    database = mongo[settings.mongo_db]
    channel_id = ObjectId(world["general"]["id"])
    alice_id = ObjectId(world["alice"].id)
    database["messages"].insert_many(
        [
            {
                "conversation_id": channel_id,
                "seq": seq,
                "author_id": alice_id,
                "author_username": "alice",
                "text": "x",
                "mentions": [],
                "edited": False,
            }
            for seq in range(1, 131)
        ]
    )
    database["conversations"].update_one({"_id": channel_id}, {"$set": {"last_seq": 130}})
    mongo.close()

    assert channel_unread(world["bob"], world["general"]) == 100


def test_editing_a_message_does_not_create_unread(world):
    sent = say(world["alice"], world["general"], "one")
    read(world["bob"], world["general"])
    world["alice"].patch(f"/conversations/{world['general']['id']}/messages/{sent['id']}", json={"text": "one!"})
    assert channel_unread(world["bob"], world["general"]) == 0


def test_reading_tells_the_users_own_sockets_and_nobody_elses(world):
    say(world["alice"], world["general"], "one")
    with world["bob"].ws() as bob_second_tab, world["alice"].ws() as alice_ws:
        read(world["bob"], world["general"])
        event = until(bob_second_tab, "read.updated")
        assert event["conversation_id"] == world["general"]["id"]

        say(world["bob"], world["general"], "marker")
        # Alice got the marker message but never a read.updated for Bob's read.
        seen = []
        for _ in range(3):
            seen.append(alice_ws.receive_json()["type"])
            if "message.created" in seen:
                break
        assert "read.updated" not in seen
