import os
from urllib.parse import urlparse, urlunparse

# Point the app at test-only storage before anything imports the app settings.
os.environ["MONGO_DB"] = "cross_test"
os.environ["WS_SESSION_CHECK_SECONDS"] = "1"
os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
_redis_base = os.environ.get("REDIS_URL", "redis://localhost:6379/0")
os.environ["REDIS_URL"] = urlunparse(urlparse(_redis_base)._replace(path="/15"))

import pymongo  # noqa: E402
import pytest  # noqa: E402
import redis  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.main import app  # noqa: E402

settings = get_settings()


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def make_user(client):
    """Factory: make_user("alice") signs up and returns an Actor with that user's session."""
    from tests.helpers import sign_up

    def _make(username: str, **kwargs):
        return sign_up(client, username, **kwargs)

    return _make


@pytest.fixture(autouse=True)
def clean_state(client):
    """Empty every collection (keeping indexes) and Redis before each test."""
    mongo = pymongo.MongoClient(settings.mongo_url)
    database = mongo[settings.mongo_db]
    for name in database.list_collection_names():
        database[name].delete_many({})
    mongo.close()
    r = redis.Redis.from_url(settings.redis_url)
    r.flushdb()
    r.close()
    yield
