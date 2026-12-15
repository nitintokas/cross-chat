import os

from app.config import Settings
from app.main import app


def test_api_title_is_cross_chat(client):
    assert app.title == "Cross Chat"
    assert client.get("/openapi.json").json()["info"]["title"] == "Cross Chat"


def test_default_database_is_cross_chat(monkeypatch):
    monkeypatch.delenv("MONGO_DB", raising=False)
    assert Settings(_env_file=None).mongo_db == "cross_chat"


def test_test_suite_uses_the_cross_test_database():
    assert os.environ["MONGO_DB"] == "cross_test"
