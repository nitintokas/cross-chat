from typing import Any

from fastapi.testclient import TestClient

DEFAULT_PASSWORD = "correct-horse-battery"
ORIGIN = "http://localhost:3000"


class Actor:
    """One logged-in user. Sends its own session cookie, so many users can share one TestClient."""

    def __init__(self, client: TestClient, username: str, email: str, password: str, sid: str, user_id: str):
        self.client = client
        self.username = username
        self.email = email
        self.password = password
        self.sid = sid
        self.id = user_id

    @property
    def cookie_header(self) -> dict[str, str]:
        return {"Cookie": f"sid={self.sid}"} if self.sid else {}

    def request(self, method: str, path: str, **kwargs: Any):
        headers = {**self.cookie_header, **kwargs.pop("headers", {})}
        response = self.client.request(method, f"/api{path}", headers=headers, **kwargs)
        self.client.cookies.clear()
        return response

    def get(self, path: str, **kwargs: Any):
        return self.request("GET", path, **kwargs)

    def post(self, path: str, **kwargs: Any):
        return self.request("POST", path, **kwargs)

    def patch(self, path: str, **kwargs: Any):
        return self.request("PATCH", path, **kwargs)

    def ws(self, path: str = "/ws", **kwargs: Any):
        headers = {**self.cookie_header, **kwargs.pop("headers", {})}
        return self.client.websocket_connect(f"/api{path}", headers=headers, **kwargs)


def anonymous_request(client: TestClient, method: str, path: str, **kwargs: Any):
    response = client.request(method, f"/api{path}", **kwargs)
    client.cookies.clear()
    return response


def signup_payload(username: str, email: str | None = None, password: str = DEFAULT_PASSWORD) -> dict[str, str]:
    return {
        "username": username,
        "email": email or f"{username.lower()}@example.com",
        "password": password,
    }


def sign_up(client: TestClient, username: str, email: str | None = None, password: str = DEFAULT_PASSWORD) -> Actor:
    payload = signup_payload(username, email, password)
    response = anonymous_request(client, "POST", "/auth/signup", json=payload)
    assert response.status_code == 201, response.text
    sid = response.headers["set-cookie"].split("sid=", 1)[1].split(";", 1)[0]
    return Actor(client, payload["username"], payload["email"], password, sid, response.json()["id"])
