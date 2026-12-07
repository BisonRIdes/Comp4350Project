import json
import logging
from unittest.mock import MagicMock

import pytest
import stripe
from fastapi import HTTPException

from tests.helpers import STRIPE_WEBHOOK_SECRET, stripe_signature
from util import stripe_api

pytestmark = pytest.mark.regression


@pytest.fixture
def client(monkeypatch):
    """The StripeClient our helpers create, with every Stripe call replaced."""
    fake = MagicMock()
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_123")
    monkeypatch.setattr(stripe, "StripeClient", lambda api_key: fake)
    return fake


async def test_start_payment(client):
    await stripe_api.start_payment("req-1", 500, "acct_driver")

    client.v1.payment_intents.create.assert_called_once_with(
        params={
            "amount": 500,
            "currency": "cad",
            "metadata": {"request_id": "req-1"},
            "transfer_data": {"destination": "acct_driver"},
        },
        options={"idempotency_key": "pay-req-1-500-acct_driver"},
    )


async def test_get_change_and_cancel_a_payment(client):
    await stripe_api.get_payment("pi_1")
    await stripe_api.change_amount("pi_1", 650)
    await stripe_api.cancel_payment("pi_1")

    client.v1.payment_intents.retrieve.assert_called_once_with("pi_1")
    client.v1.payment_intents.update.assert_called_once_with("pi_1", params={"amount": 650})
    client.v1.payment_intents.cancel.assert_called_once_with(
        "pi_1", options={"idempotency_key": "cancel-pi_1"}
    )


async def test_refund_takes_the_money_back_from_the_driver(client):
    client.v1.payment_intents.retrieve.return_value.transfer_data = {"destination": "acct_d"}

    await stripe_api.refund_payment("pi_1")

    client.v1.refunds.create.assert_called_once_with(
        params={"payment_intent": "pi_1", "reverse_transfer": True},
        # refunding twice by accident is impossible
        options={"idempotency_key": "refund-pi_1"},
    )


async def test_refund_of_a_payment_that_never_went_to_a_driver(client):
    client.v1.payment_intents.retrieve.return_value.transfer_data = None

    await stripe_api.refund_payment("pi_1")

    assert client.v1.refunds.create.call_args.kwargs["params"] == {"payment_intent": "pi_1"}


async def test_without_a_secret_key_payments_are_unavailable():
    with pytest.raises(HTTPException) as error:
        await stripe_api.start_payment("req-1", 500, "acct_driver")

    assert error.value.status_code == 503


async def test_a_stripe_error_is_logged_and_becomes_a_502(client, caplog):
    client.v1.payment_intents.create.side_effect = stripe.APIConnectionError("no network")

    with caplog.at_level(logging.ERROR), pytest.raises(HTTPException) as error:
        await stripe_api.start_payment("req-1", 500, "acct_driver")

    assert error.value.status_code == 502
    assert "no network" in caplog.text


def test_read_webhook_event(monkeypatch):
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", STRIPE_WEBHOOK_SECRET)
    payload = json.dumps(
        {"id": "evt_1", "object": "event", "type": "payment_intent.succeeded", "data": {}}
    )

    event = stripe_api.read_webhook_event(payload.encode(), stripe_signature(payload))

    assert event.type == "payment_intent.succeeded"


def test_webhook_signed_with_another_secret_is_rejected(monkeypatch):
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", STRIPE_WEBHOOK_SECRET)
    payload = json.dumps({"id": "evt_1", "object": "event", "type": "payment_intent.succeeded"})

    assert (
        stripe_api.read_webhook_event(payload.encode(), stripe_signature(payload, "whsec_other"))
        is None
    )
    assert stripe_api.read_webhook_event(payload.encode(), None) is None


def test_webhook_that_isnt_json_is_rejected(monkeypatch):
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", STRIPE_WEBHOOK_SECRET)

    assert stripe_api.read_webhook_event(b"not json", stripe_signature("not json")) is None


def test_webhook_without_a_secret_is_unavailable():
    with pytest.raises(HTTPException) as error:
        stripe_api.read_webhook_event(b"{}", "t=1,v1=abc")

    assert error.value.status_code == 503


async def test_create_driver_account(client):
    await stripe_api.create_driver_account("u1", "alice@myumanitoba.ca")

    kwargs = client.v1.accounts.create.call_args.kwargs
    assert kwargs["params"]["type"] == "express"
    assert kwargs["params"]["country"] == "CA"
    assert kwargs["params"]["capabilities"]["transfers"] == {"requested": True}
    assert kwargs["options"] == {"idempotency_key": "driver-account-u1"}


async def test_driver_account_links(client):
    client.v1.account_links.create.return_value.url = "https://connect.stripe.com/setup/x"
    client.v1.accounts.login_links.create.return_value.url = "https://connect.stripe.com/express/y"

    onboarding = await stripe_api.onboarding_link("acct_1", "https://app.bisonrides.me/payouts")
    dashboard = await stripe_api.dashboard_link("acct_1")
    await stripe_api.get_account("acct_1")

    assert onboarding == "https://connect.stripe.com/setup/x"
    assert client.v1.account_links.create.call_args.kwargs["params"] == {
        "account": "acct_1",
        "type": "account_onboarding",
        "return_url": "https://app.bisonrides.me/payouts",
        "refresh_url": "https://app.bisonrides.me/payouts",
    }
    assert dashboard == "https://connect.stripe.com/express/y"
    client.v1.accounts.retrieve.assert_called_once_with("acct_1")


async def test_give_back_refunds_a_paid_seat_and_cancels_an_unpaid_one(client):
    await stripe_api.give_back("pi_paid", paid=True)
    await stripe_api.give_back("pi_unpaid", paid=False)

    assert client.v1.refunds.create.call_args.kwargs["params"]["payment_intent"] == "pi_paid"
    assert client.v1.payment_intents.cancel.call_args.args == ("pi_unpaid",)
