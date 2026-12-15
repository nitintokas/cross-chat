from pathlib import Path

import pymongo

from app.config import get_settings

settings = get_settings()
APP_DIR = Path(__file__).resolve().parent.parent / "app"


def test_no_user_or_conversation_document_has_a_lowercase_copy(make_user):
    alice = make_user("Alice")
    bob = make_user("bob")
    alice.post("/channels", json={"name": "General"})
    alice.post("/dms", json={"user_id": bob.id})

    database = pymongo.MongoClient(settings.mongo_url)[settings.mongo_db]
    for collection in ("users", "conversations"):
        documents = list(database[collection].find())
        assert documents, collection
        for document in documents:
            assert not [key for key in document if key.endswith("_lower")], (collection, document)


def test_no_index_on_users_or_conversations_refers_to_a_lowercase_copy(client):
    database = pymongo.MongoClient(settings.mongo_url)[settings.mongo_db]
    for collection in ("users", "conversations"):
        for name, info in database[collection].index_information().items():
            assert "_lower" not in name, (collection, name)
            assert not [field for field, _ in info["key"] if field.endswith("_lower")], (collection, name)


def test_usernames_and_emails_are_unique_through_their_own_fields(client):
    database = pymongo.MongoClient(settings.mongo_url)[settings.mongo_db]
    indexes = database["users"].index_information()
    unique_keys = {tuple(field for field, _ in info["key"]) for info in indexes.values() if info.get("unique")}
    assert ("username",) in unique_keys
    assert ("email",) in unique_keys


def test_application_code_does_not_use_lowercase_copies():
    offenders = [str(path.relative_to(APP_DIR)) for path in APP_DIR.rglob("*.py") if "_lower" in path.read_text()]
    assert offenders == []
