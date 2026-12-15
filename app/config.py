from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=None, extra="ignore")

    mongo_url: str = "mongodb://localhost:27017"
    mongo_db: str = "cross_chat"
    redis_url: str = "redis://localhost:6379/0"

    cookie_name: str = "sid"
    cookie_secure: bool = False
    session_idle_ttl_seconds: int = 8 * 60 * 60
    allowed_origins: str = "http://localhost:3000"

    # Single source for the message limit (spec: one configurable value).
    message_max_length: int = 4000
    page_size_default: int = 30
    page_size_max: int = 100

    login_max_failures: int = 5
    login_fail_window_seconds: int = 15 * 60

    membership_cache_ttl_seconds: int = 300
    directory_cache_ttl_seconds: int = 60
    ws_session_check_seconds: int = 30

    @property
    def origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
