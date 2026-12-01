import json
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from database import SessionLocal
from main import app
from models import Payment, Ride
from routers import payments
from tests.helpers import (
    STRIPE_WEBHOOK_SECRET,
    auth,
    client,
    make_payment,
    make_payout_account,
    make_request,
    make_ride,
    make_user,
    stripe_signature,
)
from util import stripe_api

pytestmark = pytest.mark.regression


async def accepted_seat(price_cents: int | None = 500) -> tuple[str, str, str]:
    """A rider whose request the driver accepted. Returns (driver id, rider id, request id)."""
    driver_id = await make_user("driver", True)
    await make_payout_account(driver_id)
    ride_id = await make_ride(driver_id, price_cents=price_cents)
    rider_id = await make_user("rider")
    request_id = await make_request(ride_id, rider_id, "accepted")
    return driver_id, rider_id, request_id


# start a payment


async def test_start_payment(fake_stripe):
    driver_id, rider_id, request_id = await accepted_seat(price_cents=500)

    response = client.post(f"/requests/{request_id}/payment", headers=auth(rider_id))

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "unpaid"
    assert body["amount_cents"] == 500
    assert body["client_secret"] == f"pi_{request_id}_secret"
    # the payment goes to the driver's Stripe account
    assert fake_stripe.calls == [("start", request_id, 500, f"acct_{driver_id}")]
    async with SessionLocal() as db:
        payment = await db.get(Payment, request_id)
    assert payment.stripe_payment_id == f"pi_{request_id}"
    assert payment.status == "unpaid"


async def test_start_payment_again_reuses_the_same_payment(fake_stripe):
    _, rider_id, request_id = await accepted_seat()

    client.post(f"/requests/{request_id}/payment", headers=auth(rider_id))
    response = client.post(f"/requests/{request_id}/payment", headers=auth(rider_id))

    assert response.status_code == 200
    assert response.json()["client_secret"] == f"pi_{request_id}_secret"
    assert [call[0] for call in fake_stripe.calls] == ["start", "get"]


async def test_start_payment_from_two_tabs_at_once(fake_stripe, monkeypatch):
    _, rider_id, request_id = await accepted_seat()

    async def other_tab_saves_first(request_id, amount_cents, driver_account_id):
        intent = await fake_stripe.start_payment(request_id, amount_cents, driver_account_id)
        await make_payment(request_id)
        return intent

    monkeypatch.setattr(stripe_api, "start_payment", other_tab_saves_first)

    response = client.post(f"/requests/{request_id}/payment", headers=auth(rider_id))

    assert response.status_code == 200
    assert response.json()["client_secret"] == f"pi_{request_id}_secret"


async def test_start_payment_after_the_driver_changed_the_price(fake_stripe):
    driver_id, rider_id, request_id = await accepted_seat(price_cents=500)
    client.post(f"/requests/{request_id}/payment", headers=auth(rider_id))
    async with SessionLocal() as db:
        ride = (await db.scalars(select(Ride))).one()
    client.patch(f"/rides/{ride.id}", json={"price_cents": 650}, headers=auth(driver_id))

    response = client.post(f"/requests/{request_id}/payment", headers=auth(rider_id))

    assert response.json()["amount_cents"] == 650
    assert ("change", f"pi_{request_id}", 650) in fake_stripe.calls
    async with SessionLocal() as db:
        assert (await db.get(Payment, request_id)).amount_cents == 650


async def test_start_payment_already_paid_in_the_browser(fake_stripe):
    _, rider_id, request_id = await accepted_seat()
    client.post(f"/requests/{request_id}/payment", headers=auth(rider_id))
    # the rider paid, but Stripe's webhook hasn't reached us yet
    fake_stripe.status = "succeeded"

    response = client.post(f"/requests/{request_id}/payment", headers=auth(rider_id))

    assert response.json()["status"] == "processing"
    assert response.json()["client_secret"] is None
    assert not any(call[0] == "change" for call in fake_stripe.calls)


async def test_start_payment_when_already_paid(fake_stripe):
    _, rider_id, request_id = await accepted_seat()
    await make_payment(request_id, "paid", 500)

    response = client.post(f"/requests/{request_id}/payment", headers=auth(rider_id))

    assert response.json() == {
        "request_id": request_id,
        "ride_id": response.json()["ride_id"],
        "amount_cents": 500,
        "status": "paid",
        "client_secret": None,
    }
    assert fake_stripe.calls == []


async def test_start_payment_for_a_ride_without_a_price(fake_stripe):
    _, rider_id, request_id = await accepted_seat(price_cents=None)

    response = client.post(f"/requests/{request_id}/payment", headers=auth(rider_id))

    assert response.status_code == 409
    assert fake_stripe.calls == []


async def test_start_payment_before_the_driver_accepts(fake_stripe):
    driver_id = await make_user("driver", True)
    ride_id = await make_ride(driver_id, price_cents=500)
    rider_id = await make_user("rider")
    request_id = await make_request(ride_id, rider_id, "pending")

    response = client.post(f"/requests/{request_id}/payment", headers=auth(rider_id))

    assert response.status_code == 409


async def test_start_payment_for_someone_elses_seat(fake_stripe):
    _, _, request_id = await accepted_seat()
    other_id = await make_user("other")

    response = client.post(f"/requests/{request_id}/payment", headers=auth(other_id))

    assert response.status_code == 403
    assert fake_stripe.calls == []


async def test_start_payment_for_a_missing_request(fake_stripe):
    rider_id = await make_user("rider")

    response = client.post("/requests/nope/payment", headers=auth(rider_id))

    assert response.status_code == 404


async def test_start_payment_not_logged_in():
    response = client.post("/requests/nope/payment")

    assert response.status_code == 401


async def test_start_payment_before_the_driver_set_up_payouts(fake_stripe):
    driver_id = await make_user("driver", True)
    ride_id = await make_ride(driver_id, price_cents=500)
    rider_id = await make_user("rider")
    request_id = await make_request(ride_id, rider_id, "accepted")

    response = client.post(f"/requests/{request_id}/payment", headers=auth(rider_id))

    assert response.status_code == 409
    assert "hasn't finished setting up payouts" in response.json()["detail"]
    assert fake_stripe.calls == []


async def test_start_payment_while_the_drivers_payouts_are_incomplete(fake_stripe):
    _, rider_id, request_id = await accepted_seat()
    fake_stripe.transfers = "inactive"

    response = client.post(f"/requests/{request_id}/payment", headers=auth(rider_id))

    assert response.status_code == 409


# read a payment


async def test_read_payment_before_paying():
    _, rider_id, request_id = await accepted_seat(price_cents=500)

    response = client.get(f"/requests/{request_id}/payment", headers=auth(rider_id))

    assert response.status_code == 200
    assert response.json()["status"] == "unpaid"
    assert response.json()["amount_cents"] == 500
    assert response.json()["client_secret"] is None


async def test_read_payment_once_paid():
    _, rider_id, request_id = await accepted_seat(price_cents=650)
    await make_payment(request_id, "paid", 500)

    response = client.get(f"/requests/{request_id}/payment", headers=auth(rider_id))

    assert response.json()["status"] == "paid"
    # what the rider actually paid, even though the driver changed the price since
    assert response.json()["amount_cents"] == 500


async def test_read_payment_for_a_ride_without_a_price():
    _, rider_id, request_id = await accepted_seat(price_cents=None)

    response = client.get(f"/requests/{request_id}/payment", headers=auth(rider_id))

    assert response.json()["amount_cents"] is None


# Stripe's webhook

# Stripe calls the webhook without our x-key
stripe_client = TestClient(app)


@pytest.fixture
def webhook_secret(monkeypatch):
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", STRIPE_WEBHOOK_SECRET)


@pytest.fixture
def receipts(monkeypatch):
    """Replaces the receipt email, to check who would have got one."""
    sent = AsyncMock()
    monkeypatch.setattr(payments, "send_payment_receipt", sent)
    return sent


def payment_succeeded(intent_id: str, amount_cents: int = 500) -> str:
    """The body of the event Stripe sends when a payment goes through."""
    intent = {"id": intent_id, "object": "payment_intent", "amount_received": amount_cents}
    event = {"id": "evt_1", "object": "event", "type": "payment_intent.succeeded"}
    return json.dumps({**event, "data": {"object": intent}})


def send_webhook(payload: str, signature: str | None = None):
    signature = signature or stripe_signature(payload)
    return stripe_client.post(
        "/payments/webhook", content=payload, headers={"stripe-signature": signature}
    )


async def test_webhook_marks_the_seat_paid(webhook_secret, receipts):
    _, rider_id, request_id = await accepted_seat()
    await make_payment(request_id)

    response = send_webhook(payment_succeeded(f"pi_{request_id}", 500))

    assert response.status_code == 204
    async with SessionLocal() as db:
        assert (await db.get(Payment, request_id)).status == "paid"
    seat = client.get(f"/requests/{request_id}/payment", headers=auth(rider_id))
    assert seat.json()["status"] == "paid"
    receipts.assert_awaited_once_with("rider@myumanitoba.ca", request_id, 500)


async def test_webhook_sent_twice_counts_once(webhook_secret, receipts):
    _, _, request_id = await accepted_seat()
    await make_payment(request_id)

    send_webhook(payment_succeeded(f"pi_{request_id}", 500))
    response = send_webhook(payment_succeeded(f"pi_{request_id}", 999))

    assert response.status_code == 204
    async with SessionLocal() as db:
        assert (await db.get(Payment, request_id)).amount_cents == 500
    receipts.assert_awaited_once()


async def test_webhook_with_a_forged_signature(webhook_secret):
    _, _, request_id = await accepted_seat()
    await make_payment(request_id)
    payload = payment_succeeded(f"pi_{request_id}")

    response = send_webhook(payload, stripe_signature(payload, "whsec_someone_else"))

    assert response.status_code == 400
    async with SessionLocal() as db:
        assert (await db.get(Payment, request_id)).status == "unpaid"


async def test_webhook_for_a_payment_we_dont_have(webhook_secret):
    response = send_webhook(payment_succeeded("pi_unknown"))

    assert response.status_code == 204


async def test_webhook_ignores_other_events(webhook_secret):
    _, _, request_id = await accepted_seat()
    await make_payment(request_id)
    payload = payment_succeeded(f"pi_{request_id}").replace(
        "payment_intent.succeeded", "payment_intent.payment_failed"
    )

    response = send_webhook(payload)

    assert response.status_code == 204
    async with SessionLocal() as db:
        assert (await db.get(Payment, request_id)).status == "unpaid"


def test_only_the_webhook_skips_the_api_key():
    assert stripe_client.get("/rides").status_code == 401
    assert stripe_client.post("/requests/nope/payment").status_code == 401
