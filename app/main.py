from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI

from app import db, redis_client
from app.deps import verify_origin
from app.routers import auth, channels, config, dms, messages, read, search, users, ws


@asynccontextmanager
async def lifespan(_: FastAPI):
    db.connect()
    redis_client.connect()
    await db.ensure_indexes()
    try:
        yield
    finally:
        await redis_client.close()
        await db.close()


app = FastAPI(title="Cross Chat", lifespan=lifespan)
for router in (
    auth.router,
    channels.router,
    messages.router,
    read.router,
    config.router,
    dms.router,
    users.router,
    search.router,
):
    app.include_router(router, prefix="/api", dependencies=[Depends(verify_origin)])
app.include_router(ws.router, prefix="/api")


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}
