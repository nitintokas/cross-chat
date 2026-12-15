from tests.helpers import anonymous_request


def start_dm(actor, other):
    return actor.post("/dms", json={"user_id": other.id})


def test_starting_a_dm_creates_it_and_reuses_it_from_either_side(make_user):
    alice = make_user("alice")
    bob = make_user("bob")

    first = start_dm(alice, bob)
    again = start_dm(alice, bob)
    from_bob = start_dm(bob, alice)

    assert first.status_code == 201
    assert again.status_code == 200
    assert from_bob.status_code == 200
    assert first.json()["id"] == again.json()["id"] == from_bob.json()["id"]
    assert first.json()["other_user"] == {"id": bob.id, "username": "bob"}
    assert from_bob.json()["other_user"] == {"id": alice.id, "username": "alice"}


def test_dm_list_is_ordered_by_the_other_username(make_user):
    alice = make_user("alice")
    for name in ["zed", "Bea", "moe"]:
        start_dm(alice, make_user(name))

    assert [item["other_user"]["username"] for item in alice.get("/dms").json()] == ["bea", "moe", "zed"]


def test_both_users_list_the_dm_and_it_is_not_a_channel(make_user):
    alice = make_user("alice")
    bob = make_user("bob")
    carol = make_user("carol")
    dm = start_dm(alice, bob).json()

    assert alice.get("/dms").json() == [dm]
    assert [item["other_user"]["username"] for item in bob.get("/dms").json()] == ["alice"]
    assert carol.get("/dms").json() == []
    for actor in (alice, bob, carol):
        listing = actor.get("/channels").json()
        assert listing["joined"] == [] and listing["others"] == []
        assert actor.get(f"/channels/{dm['id']}").status_code == 404


def test_dm_with_yourself_unknown_or_invalid_user_is_rejected(make_user):
    alice = make_user("alice")
    assert alice.post("/dms", json={"user_id": alice.id}).status_code == 422
    assert alice.post("/dms", json={"user_id": "64b64b64b64b64b64b64b64b"}).status_code == 404
    assert alice.post("/dms", json={"user_id": "not-an-id"}).status_code == 404


def test_dm_requires_login(client):
    assert anonymous_request(client, "POST", "/dms", json={"user_id": "x"}).status_code == 401
    assert anonymous_request(client, "GET", "/dms").status_code == 401


def test_both_participants_share_the_same_messages(make_user):
    alice = make_user("alice")
    bob = make_user("bob")
    dm = start_dm(alice, bob).json()
    path = f"/conversations/{dm['id']}/messages"

    sent = alice.post(path, json={"text": "hi bob"})
    reply = bob.post(path, json={"text": "hi alice"})

    assert sent.status_code == 201 and reply.status_code == 201
    for actor in (alice, bob):
        page = actor.get(path).json()
        assert [m["text"] for m in page["items"]] == ["hi alice", "hi bob"]
        assert [m["seq"] for m in page["items"]] == [2, 1]


def test_a_third_user_cannot_see_or_post_in_a_dm(make_user):
    alice = make_user("alice")
    bob = make_user("bob")
    carol = make_user("carol")
    dm = start_dm(alice, bob).json()
    path = f"/conversations/{dm['id']}/messages"
    message = alice.post(path, json={"text": "secret"}).json()

    assert carol.get(path).status_code == 404
    assert carol.post(path, json={"text": "hi"}).status_code == 404
    assert carol.patch(f"{path}/{message['id']}", json={"text": "x"}).status_code == 404


def test_tags_are_rejected_in_direct_messages(make_user):
    alice = make_user("alice")
    bob = make_user("bob")
    dm = start_dm(alice, bob).json()

    response = alice.post(f"/conversations/{dm['id']}/messages", json={"text": "hi @bob", "mentions": [bob.id]})

    assert response.status_code == 422
    assert "direct" in response.json()["detail"].lower()
    message = alice.post(f"/conversations/{dm['id']}/messages", json={"text": "hi"}).json()
    edit = alice.patch(f"/conversations/{dm['id']}/messages/{message['id']}", json={"text": "hi @bob", "mentions": [bob.id]})
    assert edit.status_code == 422


def test_dm_messages_follow_the_same_edit_and_length_rules(make_user):
    alice = make_user("alice")
    bob = make_user("bob")
    dm = start_dm(alice, bob).json()
    path = f"/conversations/{dm['id']}/messages"
    message = alice.post(path, json={"text": "hello"}).json()

    edited = alice.patch(f"{path}/{message['id']}", json={"text": "hello again"})
    assert edited.status_code == 200 and edited.json()["edited"] is True
    assert bob.patch(f"{path}/{message['id']}", json={"text": "nope"}).status_code == 403
    assert alice.post(path, json={"text": "  "}).status_code == 422
    assert alice.post(path, json={"text": "x" * 4001}).status_code == 422


def test_a_dm_cannot_be_left_or_joined_as_a_channel(make_user):
    alice = make_user("alice")
    bob = make_user("bob")
    carol = make_user("carol")
    dm = start_dm(alice, bob).json()

    assert alice.post(f"/channels/{dm['id']}/leave").status_code == 404
    assert carol.post(f"/channels/{dm['id']}/join").status_code == 404
    assert alice.get(f"/conversations/{dm['id']}/messages").status_code == 200
    assert [item["id"] for item in alice.get("/dms").json()] == [dm["id"]]


def test_user_search_by_prefix_excludes_self_and_never_exposes_email(make_user, client):
    alice = make_user("alice")
    make_user("alan")
    make_user("bob")

    found = alice.get("/users", params={"q": "AL"}).json()

    assert [u["username"] for u in found] == ["alan"]
    assert all(set(u) == {"id", "username"} for u in found)
    assert alice.get("/users", params={"q": "zz"}).json() == []
    assert alice.get("/users").status_code == 422
    assert alice.get("/users", params={"q": ""}).status_code == 422
    assert anonymous_request(client, "GET", "/users", params={"q": "a"}).status_code == 401
    assert "@example.com" not in alice.get("/users", params={"q": "b"}).text


def test_user_search_returns_at_most_ten(make_user):
    alice = make_user("alice")
    for number in range(12):
        make_user(f"user{number:02d}")
    assert len(alice.get("/users", params={"q": "user"}).json()) == 10
