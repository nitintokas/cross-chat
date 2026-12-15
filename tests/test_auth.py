import pytest

from tests.helpers import DEFAULT_PASSWORD, anonymous_request, signup_payload


def signup(client, **overrides):
    payload = {**signup_payload("alice"), **overrides}
    return anonymous_request(client, "POST", "/auth/signup", json=payload)


def test_signup_creates_account_sets_session_cookie_and_me_works(client):
    response = signup(client)

    assert response.status_code == 201
    body = response.json()
    assert body["username"] == "alice"
    assert body["email"] == "alice@example.com"
    assert "password" not in body and "password_hash" not in body

    cookie = response.headers["set-cookie"].lower()
    assert "sid=" in cookie
    assert "httponly" in cookie
    assert "samesite=lax" in cookie

    sid = response.headers["set-cookie"].split("sid=", 1)[1].split(";", 1)[0]
    me = anonymous_request(client, "GET", "/auth/me", headers={"Cookie": f"sid={sid}"})
    assert me.status_code == 200
    assert me.json()["username"] == "alice"
    assert me.json()["email"] == "alice@example.com"


def test_signup_rejects_taken_username_ignoring_case(client):
    assert signup(client).status_code == 201
    response = signup(client, username="ALICE", email="other@example.com")
    assert response.status_code == 409
    assert "username" in response.json()["detail"].lower()


def test_signup_rejects_taken_email_ignoring_case(client):
    assert signup(client).status_code == 201
    response = signup(client, username="bob", email="ALICE@Example.com")
    assert response.status_code == 409
    assert "email" in response.json()["detail"].lower()


def test_signup_stores_username_and_email_in_lowercase(client):
    response = signup(client, username="Alice", email="Alice@Example.COM")

    assert response.status_code == 201
    assert response.json()["username"] == "alice"
    assert response.json()["email"] == "alice@example.com"
    sid = response.headers["set-cookie"].split("sid=", 1)[1].split(";", 1)[0]
    me = anonymous_request(client, "GET", "/auth/me", headers={"Cookie": f"sid={sid}"})
    assert me.json()["username"] == "alice"
    assert me.json()["email"] == "alice@example.com"


def test_signup_rejects_a_duplicate_email_in_another_case(client):
    assert signup(client, email="alice@example.com").status_code == 201
    response = signup(client, username="bob", email="alice@example.COM")
    assert response.status_code == 409
    assert "email" in response.json()["detail"].lower()


def test_login_throttle_counts_every_spelling_of_the_username_together(client):
    signup(client)
    for name in ["Alice", "alice", "ALICE", "Alice", "alice"]:
        assert login(client, username=name, password="wrong-password").status_code == 401

    assert login(client, username="aLiCe").status_code == 429


@pytest.mark.parametrize("username", ["ab", "a" * 33, "has space", "dash-name", "émile", ""])
def test_signup_rejects_invalid_username(client, username):
    assert signup(client, username=username).status_code == 422


@pytest.mark.parametrize("email", ["not-an-email", "missing@tld", "@example.com", ""])
def test_signup_rejects_malformed_email(client, email):
    assert signup(client, email=email).status_code == 422


@pytest.mark.parametrize("password", ["short7!", "x" * 129, ""])
def test_signup_rejects_password_outside_8_to_128(client, password):
    assert signup(client, password=password).status_code == 422


def test_signup_accepts_password_boundaries(client):
    assert signup(client, password="12345678").status_code == 201
    assert signup(client, username="bob", email="bob@example.com", password="x" * 128).status_code == 201


def test_signup_failure_does_not_set_a_cookie(client):
    response = signup(client, password="short")
    assert "set-cookie" not in response.headers


def login(client, username="alice", password=DEFAULT_PASSWORD):
    return anonymous_request(client, "POST", "/auth/login", json={"username": username, "password": password})


def test_login_succeeds_with_valid_credentials_ignoring_username_case(client):
    signup(client)
    response = login(client, username="ALICE")
    assert response.status_code == 200
    assert response.json()["username"] == "alice"
    assert "sid=" in response.headers["set-cookie"]


def test_login_gives_same_generic_error_for_wrong_password_and_unknown_user(client):
    signup(client)
    wrong_password = login(client, password="wrong-password")
    unknown_user = login(client, username="nobody")

    assert wrong_password.status_code == 401
    assert unknown_user.status_code == 401
    assert wrong_password.json() == unknown_user.json()
    assert "set-cookie" not in wrong_password.headers


def test_login_is_blocked_after_five_failures_even_with_the_right_password(client):
    signup(client)
    for _ in range(5):
        assert login(client, password="wrong-password").status_code == 401

    blocked = login(client)  # correct password
    assert blocked.status_code == 429
    assert "set-cookie" not in blocked.headers


def test_login_failures_for_one_username_do_not_block_another(client):
    signup(client)
    signup(client, username="bob", email="bob@example.com")
    for _ in range(5):
        login(client, password="wrong-password")

    assert login(client, username="bob").status_code == 200


def test_successful_login_resets_the_failure_counter(client):
    signup(client)
    for _ in range(4):
        login(client, password="wrong-password")
    assert login(client).status_code == 200
    for _ in range(4):
        assert login(client, password="wrong-password").status_code == 401
    assert login(client).status_code == 200


def sid_from(response):
    return response.headers["set-cookie"].split("sid=", 1)[1].split(";", 1)[0]


def me_with(client, sid):
    return anonymous_request(client, "GET", "/auth/me", headers={"Cookie": f"sid={sid}"})


def test_me_without_cookie_or_with_unknown_session_is_401(client):
    assert anonymous_request(client, "GET", "/auth/me").status_code == 401
    assert me_with(client, "not-a-real-session").status_code == 401


def test_logout_ends_the_session_and_clears_the_cookie(client):
    sid = sid_from(signup(client))

    response = anonymous_request(client, "POST", "/auth/logout", headers={"Cookie": f"sid={sid}"})

    assert response.status_code == 204
    assert "sid=" in response.headers["set-cookie"]
    assert "max-age=0" in response.headers["set-cookie"].lower()
    assert me_with(client, sid).status_code == 401


def test_logout_without_a_session_is_401(client):
    assert anonymous_request(client, "POST", "/auth/logout").status_code == 401


def test_deleted_or_expired_session_is_rejected(client):
    import time

    import redis as redis_lib

    from app.config import get_settings

    sid = sid_from(signup(client))
    r = redis_lib.Redis.from_url(get_settings().redis_url)
    assert me_with(client, sid).status_code == 200

    r.pexpire(f"session:{sid}", 50)
    time.sleep(0.15)
    assert me_with(client, sid).status_code == 401

    sid2 = sid_from(login(client))
    r.delete(f"session:{sid2}")
    assert me_with(client, sid2).status_code == 401
    r.close()


def test_activity_refreshes_the_idle_timer_and_the_cookie(client):
    import redis as redis_lib

    from app.config import get_settings

    settings = get_settings()
    sid = sid_from(signup(client))
    r = redis_lib.Redis.from_url(settings.redis_url)
    r.expire(f"session:{sid}", 100)

    response = me_with(client, sid)

    assert response.status_code == 200
    assert r.ttl(f"session:{sid}") > 1000
    assert f"max-age={settings.session_idle_ttl_seconds}" in response.headers["set-cookie"].lower()
    r.close()


def test_mutating_request_from_a_foreign_origin_is_refused(client):
    response = anonymous_request(
        client, "POST", "/auth/signup", json=signup_payload("mallory"), headers={"Origin": "http://evil.example"}
    )
    assert response.status_code == 403
    assert "set-cookie" not in response.headers
    assert anonymous_request(client, "POST", "/auth/login", json={"username": "mallory", "password": "x"},
                             headers={"Origin": "http://evil.example"}).status_code == 403


def test_mutating_request_from_the_allowed_origin_or_without_origin_is_accepted(client):
    ok = anonymous_request(
        client, "POST", "/auth/signup", json=signup_payload("carol"), headers={"Origin": "http://localhost:3000"}
    )
    assert ok.status_code == 201
    assert signup(client, username="dave", email="dave@example.com").status_code == 201
