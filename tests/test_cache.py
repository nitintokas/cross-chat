import redis as redis_lib

from app.config import get_settings


def redis_client():
    return redis_lib.Redis.from_url(get_settings().redis_url, decode_responses=True)


def test_channel_list_fills_the_caches(make_user):
    alice = make_user("alice")
    alice.post("/channels", json={"name": "general"})
    alice.get("/channels")

    r = redis_client()
    assert r.exists("cache:channel_directory") == 1
    assert r.exists(f"cache:memberships:{alice.id}") == 1
    r.close()


def test_membership_cache_is_invalidated_by_join_and_leave(make_user):
    alice = make_user("alice")
    bob = make_user("bob")
    channel = alice.post("/channels", json={"name": "general"}).json()
    r = redis_client()

    assert bob.get("/channels").json()["joined"] == []
    assert r.exists(f"cache:memberships:{bob.id}") == 1

    bob.post(f"/channels/{channel['id']}/join")
    assert r.exists(f"cache:memberships:{bob.id}") == 0
    assert [c["name"] for c in bob.get("/channels").json()["joined"]] == ["general"]

    bob.post(f"/channels/{channel['id']}/leave")
    assert r.exists(f"cache:memberships:{bob.id}") == 0
    assert bob.get("/channels").json()["joined"] == []
    r.close()


def test_directory_cache_is_invalidated_when_a_channel_is_created(make_user):
    alice = make_user("alice")
    bob = make_user("bob")
    alice.post("/channels", json={"name": "first"})
    assert [c["name"] for c in bob.get("/channels").json()["others"]] == ["first"]
    r = redis_client()
    assert r.exists("cache:channel_directory") == 1

    alice.post("/channels", json={"name": "second"})

    assert r.exists("cache:channel_directory") == 0
    assert [c["name"] for c in bob.get("/channels").json()["others"]] == ["first", "second"]
    r.close()


def test_caches_expire(make_user):
    alice = make_user("alice")
    alice.get("/channels")
    r = redis_client()
    settings = get_settings()
    assert 0 < r.ttl("cache:channel_directory") <= settings.directory_cache_ttl_seconds
    assert 0 < r.ttl(f"cache:memberships:{alice.id}") <= settings.membership_cache_ttl_seconds
    r.close()
