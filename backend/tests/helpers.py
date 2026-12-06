"""Shared setup for API tests: a client with the API key and helpers to seed the DB."""

import asyncio
import hashlib
import hmac
import os
import time
from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import uuid4

from fastapi import Response
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession

from database import SessionLocal
from main import app
from models import (
    ChatRecord,
    DriverPayoutAccount,
    Payment,
    Rating,
    Ride,
    RideDetour,
    RideRegistration,
    RideRequest,
    User,
)
from schemas import GeoJSONPoint
from util.chat_utils import find_or_create
from util.security import hash_password
from util.tokens import create_token

client = TestClient(app, headers={"x-key": os.environ["API_KEY"]})

POINT = {"type": "Point", "coordinates": [-97.14, 49.89]}
DETOUR_POINTS = [
    {"type": "Point", "coordinates": [-97.10, 49.83]},  # St Vital Centre
    {"type": "Point", "coordinates": [-97.13, 49.89]},  # The Forks
    {"type": "Point", "coordinates": [-97.16, 49.85]},  # Walmart
]
STRIPE_WEBHOOK_SECRET = "whsec_test"
# when make_ride's rides leave unless a test says otherwise (in the past, so they can be rated)
RIDE_TIME = datetime(2026, 11, 1, 14, 30, tzinfo=UTC)


def new_id() -> str:
    return str(uuid4())


def auth(user_id: str) -> dict[str, str]:
    """Headers that log a request in as this user."""
    return {"Authorization": f"Bearer {create_token(user_id, 'access', 1)}"}


async def make_user(
    name: str,
    is_driver: bool = False,
    i: str | None = None,
    verified: bool = False,
    password: str | None = None,
) -> str:
    user_id = i or new_id()
    async with SessionLocal() as db:
        user = User(
            id=user_id,
            username=name,
            email=f"{name}@myumanitoba.ca",
            # hashing is slow on purpose, so only do it for tests that log in
            password_hash=await hash_password(password) if password else "hash",
            is_driver=is_driver,
            is_verified=verified,
        )
        db.add(user)
        await db.commit()
        return user.id


async def make_ride(
    driver_id: str,
    seats: int = 2,
    price_cents: int | None = None,
    departure_time: datetime = RIDE_TIME,
) -> str:
    async with SessionLocal() as db:
        ride = Ride(
            driver_id=driver_id,
            origin_point=POINT,
            departure_time=departure_time,
            seats=seats,
            price_cents=price_cents,
        )
        db.add(ride)
        await db.commit()
        return ride.id


async def make_request(
    ride_id: str, rider_id: str, status: str = "pending", detour_point: dict | None = None
) -> str:
    async with SessionLocal() as db:
        req = RideRequest(
            ride_id=ride_id, rider_id=rider_id, status=status, detour_point=detour_point
        )
        db.add(req)
        await db.commit()
        return req.id


async def make_registration(ride: str, rider: str):
    async with SessionLocal() as db:
        reg = RideRegistration(ride_id=ride, rider_id=rider)
        db.add(reg)
        await db.commit()


async def make_rating(
    ride_id: str,
    rater_id: str,
    ratee_id: str,
    ratee_role: str,
    stars: int,
    comment: str | None = None,
    saved_at: datetime | None = None,
):
    """Save a rating straight to the DB, skipping the rules the API checks.

    `saved_at` sets when it was created and last changed; leave it out for now.
    """
    async with SessionLocal() as db:
        rating = Rating(
            ride_id=ride_id,
            rater_id=rater_id,
            ratee_id=ratee_id,
            ratee_role=ratee_role,
            stars=stars,
            comment=comment,
        )
        if saved_at is not None:
            rating.created_at = saved_at
            rating.updated_at = saved_at
        db.add(rating)
        await db.commit()


async def make_detour(ride: str, owner: str, point: GeoJSONPoint):
    async with SessionLocal() as db:
        detour = RideDetour(ride_id=ride, owner_id=owner, detour_point=point)
        db.add(detour)
        await db.commit()


def synchronize_session_commits(monkeypatch, expected_commits: int = 2) -> None:
    both_ready_to_commit = asyncio.Event()
    commit_count = 0
    original_commit = AsyncSession.commit

    async def synchronized_commit(session):
        nonlocal commit_count
        commit_count += 1
        if commit_count == expected_commits:
            both_ready_to_commit.set()
        await both_ready_to_commit.wait()
        await original_commit(session)

    monkeypatch.setattr(AsyncSession, "commit", synchronized_commit)


async def find_or_create_chat(
    ride_id: str, kind: str, rider_key: str, response: Response
) -> ChatRecord:
    async with SessionLocal() as db:
        return await find_or_create(db, ride_id, kind, rider_key, response)


async def make_payout_account(driver_id: str):
    """A driver who has started setting up payouts (FakeStripe decides how far they got)."""
    async with SessionLocal() as db:
        db.add(DriverPayoutAccount(user_id=driver_id, stripe_account_id=f"acct_{driver_id}"))
        await db.commit()


async def make_payment(request_id: str, status: str = "unpaid", amount_cents: int = 500):
    async with SessionLocal() as db:
        db.add(
            Payment(
                request_id=request_id,
                stripe_payment_id=f"pi_{request_id}",
                amount_cents=amount_cents,
                status=status,
            )
        )
        await db.commit()


class FakeStripe:
    """Stands in for util/stripe_api.py in route tests and remembers what was asked of Stripe.

    `status` is what Stripe says about the payment, e.g. set it to "succeeded" once the rider paid.
    """

    def __init__(self):
        self.status = "requires_payment_method"
        self.amount = 0
        self.calls: list[tuple] = []
        # a driver's Stripe account: whether Stripe can send them money, and if they filled the form
        self.transfers = "active"
        self.details_submitted = True

    def intent(self, intent_id: str) -> SimpleNamespace:
        return SimpleNamespace(
            id=intent_id,
            client_secret=f"{intent_id}_secret",
            status=self.status,
            amount=self.amount,
        )

    async def start_payment(
        self, request_id: str, amount_cents: int, driver_account_id: str
    ) -> SimpleNamespace:
        self.calls.append(("start", request_id, amount_cents, driver_account_id))
        self.amount = amount_cents
        return self.intent(f"pi_{request_id}")

    async def get_payment(self, intent_id: str) -> SimpleNamespace:
        self.calls.append(("get", intent_id))
        return self.intent(intent_id)

    async def change_amount(self, intent_id: str, amount_cents: int) -> SimpleNamespace:
        self.calls.append(("change", intent_id, amount_cents))
        self.amount = amount_cents
        return self.intent(intent_id)

    async def cancel_payment(self, intent_id: str) -> None:
        self.calls.append(("cancel", intent_id))

    async def refund_payment(self, intent_id: str) -> None:
        self.calls.append(("refund", intent_id))

    async def create_driver_account(self, user_id: str, email: str) -> SimpleNamespace:
        self.calls.append(("create_account", user_id))
        return SimpleNamespace(id=f"acct_{user_id}")

    async def get_account(self, account_id: str) -> SimpleNamespace:
        return SimpleNamespace(
            id=account_id,
            capabilities={"transfers": self.transfers},
            details_submitted=self.details_submitted,
        )

    async def onboarding_link(self, account_id: str, return_url: str) -> str:
        return f"https://connect.stripe.com/setup/{account_id}?return={return_url}"

    async def dashboard_link(self, account_id: str) -> str:
        return f"https://connect.stripe.com/express/{account_id}"


def stripe_signature(payload: str, secret: str = STRIPE_WEBHOOK_SECRET) -> str:
    """A Stripe-Signature header for this webhook payload, made the way Stripe makes it."""
    timestamp = int(time.time())
    signature = hmac.new(
        secret.encode(), f"{timestamp}.{payload}".encode(), hashlib.sha256
    ).hexdigest()
    return f"t={timestamp},v1={signature}"
