import pymongo
import pytest
from bson import ObjectId

from app.config import get_settings
from tests.helpers import anonymous_request

settings = get_settings()


def create_channel(actor, name="general"):
    return actor.post("/channels", json={"name": name})


def names(items):
    return [item["name"] for item in items]


def test_create_channel_makes_the_creator_a_member_and_stores_public_visibility(make_user):
    alice = make_user("alice")

    response = create_channel(alice)

    assert response.status_code == 201
    body = response.json()
    assert body["name"] == "general"
    assert body["visibility"] == "public"
    assert body["is_member"] is True
    assert alice.get(f"/channels/{body['id']}").json()["is_member"] is True
    assert names(alice.get("/channels").json()["joined"]) == ["general"]


def test_create_channel_requires_login(client):
    response = anonymous_request(client, "POST", "/channels", json={"name": "general"})
    assert response.status_code == 401
    assert anonymous_request(client, "GET", "/channels").status_code == 401


def test_duplicate_channel_name_is_rejected_ignoring_case(make_user):
    alice = make_user("alice")
    bob = make_user("bob")
    assert create_channel(alice, "General").status_code == 201

    response = create_channel(bob, "general")

    assert response.status_code == 409
    assert "taken" in response.json()["detail"].lower()


def test_channel_name_is_returned_as_typed_and_stored_without_a_lowercase_copy(make_user):
    alice = make_user("alice")

    created = create_channel(alice, "Design Team").json()

    assert created["name"] == "Design Team"
    assert alice.get(f"/channels/{created['id']}").json()["name"] == "Design Team"
    assert names(alice.get("/channels").json()["joined"]) == ["Design Team"]
    stored = pymongo.MongoClient(settings.mongo_url)[settings.mongo_db]["conversations"].find_one(
        {"_id": ObjectId(created["id"])}
    )
    assert stored["name"] == "Design Team"
    assert not [key for key in stored if key.endswith("_lower")]


def test_duplicate_channel_name_in_another_case_is_rejected_by_the_database(make_user):
    alice = make_user("alice")
    assert create_channel(alice, "Design Team").status_code == 201

    for variant in ["design team", "DESIGN TEAM"]:
        assert create_channel(alice, variant).status_code == 409


def test_channel_list_is_sorted_ignoring_case(make_user):
    alice = make_user("alice")
    for name in ["beta", "Alpha", "gamma"]:
        create_channel(alice, name)

    assert names(alice.get("/channels").json()["joined"]) == ["Alpha", "beta", "gamma"]


@pytest.mark.parametrize("name", ["", "   ", "x" * 81])
def test_channel_name_outside_1_to_80_characters_is_rejected(make_user, name):
    alice = make_user("alice")
    assert create_channel(alice, name).status_code == 422


def test_channel_name_of_80_characters_is_accepted_and_trimmed(make_user):
    alice = make_user("alice")
    assert create_channel(alice, "x" * 80).status_code == 201
    assert create_channel(alice, "  padded  ").json()["name"] == "padded"


def test_channel_list_shows_joined_channels_first_then_the_rest_sorted_by_name(make_user):
    alice = make_user("alice")
    bob = make_user("bob")
    create_channel(alice, "zeta")
    create_channel(alice, "Alpha")
    create_channel(bob, "beta")
    create_channel(bob, "Gamma")

    listing = alice.get("/channels").json()

    assert names(listing["joined"]) == ["Alpha", "zeta"]
    assert names(listing["others"]) == ["beta", "Gamma"]
    assert all(item["is_member"] for item in listing["joined"])
    assert not any(item["is_member"] for item in listing["others"])
    assert all(item["visibility"] == "public" for item in listing["joined"] + listing["others"])


def test_non_member_sees_name_and_membership_flag_but_no_messages(make_user):
    alice = make_user("alice")
    bob = make_user("bob")
    channel = create_channel(alice).json()

    body = bob.get(f"/channels/{channel['id']}").json()

    assert body == {"id": channel["id"], "name": "general", "visibility": "public", "is_member": False, "unread_count": 0}


@pytest.mark.parametrize("channel_id", ["not-an-id", "64b64b64b64b64b64b64b64b"])
def test_unknown_channel_is_404(make_user, channel_id):
    alice = make_user("alice")
    assert alice.get(f"/channels/{channel_id}").status_code == 404
    assert alice.post(f"/channels/{channel_id}/join").status_code == 404
    assert alice.post(f"/channels/{channel_id}/leave").status_code == 404


def test_join_moves_channel_to_joined_group_and_is_idempotent(make_user):
    alice = make_user("alice")
    bob = make_user("bob")
    channel = create_channel(alice).json()

    assert bob.post(f"/channels/{channel['id']}/join").status_code == 204
    assert bob.post(f"/channels/{channel['id']}/join").status_code == 204

    listing = bob.get("/channels").json()
    assert names(listing["joined"]) == ["general"]
    assert listing["others"] == []


def test_leave_moves_channel_to_other_group_is_idempotent_and_allows_rejoin(make_user):
    alice = make_user("alice")
    bob = make_user("bob")
    channel = create_channel(alice).json()
    bob.post(f"/channels/{channel['id']}/join")

    assert bob.post(f"/channels/{channel['id']}/leave").status_code == 204
    assert bob.post(f"/channels/{channel['id']}/leave").status_code == 204

    listing = bob.get("/channels").json()
    assert listing["joined"] == []
    assert names(listing["others"]) == ["general"]
    assert bob.get(f"/channels/{channel['id']}").json()["is_member"] is False

    assert bob.post(f"/channels/{channel['id']}/join").status_code == 204
    assert names(bob.get("/channels").json()["joined"]) == ["general"]


def test_creator_can_leave_and_channel_stays_joinable_by_anyone(make_user):
    alice = make_user("alice")
    bob = make_user("bob")
    channel = create_channel(alice).json()

    assert alice.post(f"/channels/{channel['id']}/leave").status_code == 204

    assert names(bob.get("/channels").json()["others"]) == ["general"]
    assert bob.post(f"/channels/{channel['id']}/join").status_code == 204
    assert names(bob.get("/channels").json()["joined"]) == ["general"]


def test_channel_routes_reject_foreign_origin(make_user):
    alice = make_user("alice")
    response = alice.post("/channels", json={"name": "general"}, headers={"Origin": "http://evil.example"})
    assert response.status_code == 403
