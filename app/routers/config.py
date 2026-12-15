from fastapi import APIRouter

from app.config import get_settings
from app.schemas import ConfigOut

router = APIRouter(tags=["config"])


@router.get("/config", response_model=ConfigOut)
async def get_config() -> ConfigOut:
    settings = get_settings()
    return ConfigOut(
        message_max_length=settings.message_max_length,
        page_size_default=settings.page_size_default,
        page_size_max=settings.page_size_max,
    )
