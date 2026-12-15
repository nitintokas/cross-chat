from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, EmailStr, Field, StringConstraints, field_validator

from app.config import get_settings

USERNAME_PATTERN = r"^[A-Za-z0-9_]{3,32}$"


class SignupRequest(BaseModel):
    username: str = Field(pattern=USERNAME_PATTERN)
    email: EmailStr = Field(max_length=254)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("username", "email")
    @classmethod
    def lowercase(cls, value: str) -> str:
        """Usernames and emails are only ever stored and compared in lowercase."""
        return value.lower()


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("username")
    @classmethod
    def lowercase(cls, value: str) -> str:
        return value.lower()


class UserPublic(BaseModel):
    """What other users may see. Never includes email."""

    id: str
    username: str


class UserMe(UserPublic):
    email: str


ChannelName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


class ChannelCreate(BaseModel):
    name: ChannelName


class ChannelOut(BaseModel):
    id: str
    name: str
    visibility: str
    is_member: bool
    unread_count: int = 0


class ChannelList(BaseModel):
    joined: list[ChannelOut]
    others: list[ChannelOut]


class MessageIn(BaseModel):
    """Body for posting and editing. One validator serves both, so the rules cannot drift apart."""

    text: str = Field(max_length=get_settings().message_max_length)
    mentions: list[str] = Field(default_factory=list, max_length=50)

    @field_validator("text")
    @classmethod
    def not_blank(cls, value: str) -> str:
        value = value.rstrip()
        if not value.strip():
            raise ValueError("Message cannot be empty")
        return value


class MentionOut(BaseModel):
    user_id: str
    username: str


class MessageOut(BaseModel):
    id: str
    conversation_id: str
    seq: int
    author: UserPublic
    text: str
    mentions: list[MentionOut]
    created_at: datetime
    updated_at: datetime
    edited: bool


class ConfigOut(BaseModel):
    message_max_length: int
    page_size_default: int
    page_size_max: int


class MessagePage(BaseModel):
    items: list[MessageOut]
    as_of: int
    has_more: bool


class DmCreate(BaseModel):
    user_id: str


class DmOut(BaseModel):
    id: str
    other_user: UserPublic
    unread_count: int = 0


class ReadRequest(BaseModel):
    seq: int | None = Field(default=None, ge=0)


class SearchConversation(BaseModel):
    id: str
    type: str
    name: str | None
    other_user: UserPublic | None


class SearchItem(BaseModel):
    message: MessageOut
    conversation: SearchConversation


class SearchPage(BaseModel):
    items: list[SearchItem]
    has_more: bool
