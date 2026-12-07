import asyncio
import logging
import os
from collections.abc import Callable
from typing import Final

import stripe
from fastapi import HTTPException

CURRENCY: Final = "cad"

logger = logging.getLogger(__name__)


def _client() -> stripe.StripeClient:
    api_key = os.getenv("STRIPE_SECRET_KEY")
    if not api_key:
        raise HTTPException(status_code=503, detail="Payments aren't set up on this server yet")
    return stripe.StripeClient(api_key)


async def _call[T](request: Callable[[], T]) -> T:
    # The Stripe library blocks while it waits, so run it in a thread like the email sender does.
    try:
        return await asyncio.to_thread(request)
    except stripe.StripeError as error:
        logger.error("Stripe request failed: %s", error)
        raise HTTPException(
            status_code=502, detail="Couldn't reach our payment provider. Try again in a minute."
        ) from error


async def start_payment(
    request_id: str, amount_cents: int, driver_account_id: str
) -> stripe.PaymentIntent:
    """Create the payment a rider confirms in the browser for this ride request.

    It's a destination charge: once it succeeds, Stripe moves the money to the driver's Stripe
    account, and pays it out from there to their bank on Stripe's payout schedule.
    """
    client = _client()
    return await _call(
        lambda: client.v1.payment_intents.create(
            params={
                "amount": amount_cents,
                "currency": CURRENCY,
                "metadata": {"request_id": request_id},
                "transfer_data": {"destination": driver_account_id},
            },
            # a double click or a second tab gets the same payment instead of a new one
            options={"idempotency_key": f"pay-{request_id}-{amount_cents}-{driver_account_id}"},
        )
    )


async def get_payment(intent_id: str) -> stripe.PaymentIntent:
    client = _client()
    return await _call(lambda: client.v1.payment_intents.retrieve(intent_id))


async def change_amount(intent_id: str, amount_cents: int) -> stripe.PaymentIntent:
    """Change what an unpaid payment charges, e.g. after the driver changed the price."""
    client = _client()
    return await _call(
        lambda: client.v1.payment_intents.update(intent_id, params={"amount": amount_cents})
    )


async def cancel_payment(intent_id: str) -> None:
    """Stop an unpaid payment from going through later."""
    client = _client()
    await _call(
        lambda: client.v1.payment_intents.cancel(
            intent_id,
            # retrying after a failure part way through mustn't fail on an already cancelled payment
            options={"idempotency_key": f"cancel-{intent_id}"},
        )
    )


async def refund_payment(intent_id: str) -> None:
    """Give the rider back everything they paid."""
    client = _client()
    params = {"payment_intent": intent_id}
    # take the money back from the driver it was sent to. Payments made before drivers were paid
    # out never left our account, so there's nothing to take back.
    if (await get_payment(intent_id)).transfer_data:
        params["reverse_transfer"] = True
    await _call(
        lambda: client.v1.refunds.create(
            params=params,
            # refunding twice by accident is impossible: Stripe answers a repeat with the first refund
            options={"idempotency_key": f"refund-{intent_id}"},
        )
    )


async def create_driver_account(user_id: str, email: str) -> stripe.Account:
    """Create the Stripe Express account a driver is paid into. Stripe's own onboarding collects
    their identity and the bank account or debit card their payouts go to."""
    client = _client()
    return await _call(
        lambda: client.v1.accounts.create(
            params={
                "type": "express",
                "country": "CA",
                "email": email,
                "business_type": "individual",
                "capabilities": {
                    "card_payments": {"requested": True},
                    "transfers": {"requested": True},
                },
                "metadata": {"user_id": user_id},
            },
            # a double click still gives the driver one account
            options={"idempotency_key": f"driver-account-{user_id}"},
        )
    )


async def get_account(account_id: str) -> stripe.Account:
    client = _client()
    return await _call(lambda: client.v1.accounts.retrieve(account_id))


async def onboarding_link(account_id: str, return_url: str) -> str:
    """A one-time link to Stripe's onboarding form, which sends the driver back to return_url."""
    client = _client()
    link = await _call(
        lambda: client.v1.account_links.create(
            params={
                "account": account_id,
                "type": "account_onboarding",
                "return_url": return_url,
                # where Stripe sends them if the link expired, to start a fresh one
                "refresh_url": return_url,
            }
        )
    )
    return link.url


async def dashboard_link(account_id: str) -> str:
    """A one-time link into the driver's Stripe Express dashboard: balance, payouts, bank details."""
    client = _client()
    link = await _call(lambda: client.v1.accounts.login_links.create(account_id))
    return link.url


async def give_back(intent_id: str, paid: bool) -> None:
    """Refund a paid seat in full, or stop an unpaid payment so it can't go through later."""
    if paid:
        await refund_payment(intent_id)
    else:
        await cancel_payment(intent_id)


def read_webhook_event(payload: bytes, signature: str | None) -> stripe.Event | None:
    """Return the event in a webhook call, or None if Stripe didn't send it.

    Stripe signs every webhook with our webhook secret, so a forged or changed call fails the check.
    """
    secret = os.getenv("STRIPE_WEBHOOK_SECRET")
    if not secret:
        raise HTTPException(status_code=503, detail="Payments aren't set up on this server yet")
    try:
        return stripe.Webhook.construct_event(payload, signature, secret)
    except (ValueError, stripe.SignatureVerificationError):
        return None
