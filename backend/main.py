import logging
import os
import secrets
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Request, Security
from fastapi.security import APIKeyHeader

from database import Base, engine
from routers import auth, chats, payments, payouts, ratings, ride_requests, rides, updates, users

API_KEY = os.environ["API_KEY"]

# Without this, Python drops our info-level messages (e.g. rides edited or cancelled), so they
# never reach Render's logs. Each line gets a timestamp.
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

header_scheme = APIKeyHeader(name="x-key", auto_error=None)


def require_key(request: Request, key: str | None = Security(header_scheme)):
    # Stripe can't send our key, so its webhook checks Stripe's signature instead
    if request.url.path == payments.WEBHOOK_PATH:
        return
    # safe comparison
    if not key or not secrets.compare_digest(key.encode(), API_KEY.encode()):
        raise HTTPException(status_code=401)


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield
    await engine.dispose()


app = FastAPI(title="BisonRides", dependencies=[Depends(require_key)], lifespan=lifespan)


@app.get("/test")
async def health_check():
    return {"message": "API is working!"}


app.include_router(users.router)
app.include_router(auth.router)
app.include_router(rides.router)
app.include_router(ride_requests.router)
app.include_router(chats.router)
app.include_router(updates.router)
app.include_router(payments.router)
app.include_router(payouts.router)
app.include_router(ratings.router)
