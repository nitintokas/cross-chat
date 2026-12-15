import pytest

from tests.helpers import anonymous_request


@pytest.fixture
def world(make_user):
    alice = make_user("alice")
    bob = make_user("bob")
    carol = make_user("carol")
    general = alice.post("/channels", json={"name": "general"}).json()
    bob.post(f"/channels/{general['id']}/join")
    return {"alice": alice, "bob": bob, "carol": carol, "general": general}


def say(actor, conversation_id, text):
    response = actor.post(f"/conversations/{conversation_id}/messages", json={"text": text})
    assert response.status_code == 201, response.text
    return response.json()


def search(actor, q, **params):
    return actor.get("/search", params={"q": q, **params})


def texts(response):
    return [item["message"]["text"] for item in response.json()["items"]]


def test_search_finds_a_whole_word_in_a_joined_channel_with_context(world):
    say(world["alice"], world["general"]["id"], "the deploy finished")
    say(world["alice"], world["general"]["id"], "lunch at noon")

    response = search(world["bob"], "deploy")

    assert response.status_code == 200
    items = response.json()["items"]
    assert len(items) == 1
    item = items[0]
    assert item["message"]["text"] == "the deploy finished"
    assert item["message"]["author"]["username"] == "alice"
    assert item["message"]["created_at"]
    assert item["conversation"] == {
        "id": world["general"]["id"],
        "type": "channel",
        "name": "general",
        "other_user": None,
    }


def test_search_matches_other_forms_of_the_word(world):
    say(world["alice"], world["general"]["id"], "we deployed it")
    assert texts(search(world["bob"], "deploying")) == ["we deployed it"]


def test_search_is_case_insensitive(world):
    say(world["alice"], world["general"]["id"], "Release Notes")
    assert texts(search(world["bob"], "release")) == ["Release Notes"]


def test_search_skips_channels_the_user_has_not_joined(world):
    secret = world["alice"].post("/channels", json={"name": "secret"}).json()
    say(world["alice"], secret["id"], "deploy codes inside")

    assert texts(search(world["bob"], "deploy")) == []
    assert texts(search(world["alice"], "deploy")) == ["deploy codes inside"]


def test_search_covers_own_dms_only(world):
    dm = world["alice"].post("/dms", json={"user_id": world["bob"].id}).json()
    say(world["alice"], dm["id"], "private deploy note")

    for actor, other in ((world["alice"], "bob"), (world["bob"], "alice")):
        items = search(actor, "deploy").json()["items"]
        assert [i["message"]["text"] for i in items] == ["private deploy note"]
        assert items[0]["conversation"]["type"] == "dm"
        assert items[0]["conversation"]["name"] is None
        assert items[0]["conversation"]["other_user"]["username"] == other
    assert texts(search(world["carol"], "deploy")) == []


def test_results_disappear_after_leaving_and_return_after_rejoining(world):
    say(world["alice"], world["general"]["id"], "deploy time")
    assert texts(search(world["bob"], "deploy")) == ["deploy time"]

    world["bob"].post(f"/channels/{world['general']['id']}/leave")
    assert texts(search(world["bob"], "deploy")) == []
    assert texts(search(world["alice"], "deploy")) == ["deploy time"]

    world["bob"].post(f"/channels/{world['general']['id']}/join")
    assert texts(search(world["bob"], "deploy")) == ["deploy time"]


def test_empty_blank_and_unmatched_queries_return_an_empty_list(world):
    say(world["alice"], world["general"]["id"], "hello there")
    for q in ("", "   ", "nomatchword"):
        response = search(world["bob"], q)
        assert response.status_code == 200
        assert response.json() == {"items": [], "has_more": False}


def test_search_reflects_edits(world):
    message = say(world["alice"], world["general"]["id"], "old wording")
    world["alice"].patch(
        f"/conversations/{world['general']['id']}/messages/{message['id']}", json={"text": "fresh wording"}
    )
    assert texts(search(world["bob"], "old")) == []
    assert texts(search(world["bob"], "fresh")) == ["fresh wording"]


def test_equally_relevant_results_are_newest_first_and_paged(world):
    for number in range(3):
        say(world["alice"], world["general"]["id"], f"status report {number}")

    first = search(world["bob"], "report", limit=2).json()
    second = search(world["bob"], "report", limit=2, skip=2).json()

    assert [i["message"]["text"] for i in first["items"]] == ["status report 2", "status report 1"]
    assert first["has_more"] is True
    assert [i["message"]["text"] for i in second["items"]] == ["status report 0"]
    assert second["has_more"] is False


def test_search_requires_login_and_valid_paging(world, client):
    assert anonymous_request(client, "GET", "/search", params={"q": "x"}).status_code == 401
    assert search(world["alice"], "x", limit=101).status_code == 422
    assert search(world["alice"], "x", skip=-1).status_code == 422
    assert world["alice"].get("/search").status_code == 422
