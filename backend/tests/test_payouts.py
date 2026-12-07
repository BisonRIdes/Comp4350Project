import pytest
from sqlalchemy import select

from database import SessionLocal
from models import DriverPayoutAccount
from tests.helpers import auth, client, make_payout_account, make_user
from util import stripe_api

pytestmark = pytest.mark.regression


# payout status


async def test_payout_status_before_starting(fake_stripe):
    driver_id = await make_user("driver", True)

    response = client.get("/payouts/me", headers=auth(driver_id))

    assert response.status_code == 200
    assert response.json() == {"status": "not_started"}


async def test_payout_status_while_stripe_still_needs_details(fake_stripe):
    driver_id = await make_user("driver", True)
    await make_payout_account(driver_id)
    fake_stripe.transfers = "inactive"

    response = client.get("/payouts/me", headers=auth(driver_id))

    assert response.json() == {"status": "incomplete"}


async def test_payout_status_once_active(fake_stripe):
    driver_id = await make_user("driver", True)
    await make_payout_account(driver_id)

    response = client.get("/payouts/me", headers=auth(driver_id))

    assert response.json() == {"status": "active"}


# onboarding


async def test_onboarding_creates_one_account_and_links_to_stripe(fake_stripe):
    driver_id = await make_user("driver", True)

    first = client.post("/payouts/onboarding", headers=auth(driver_id))
    again = client.post("/payouts/onboarding", headers=auth(driver_id))

    assert first.status_code == 200
    assert first.json()["url"].startswith(f"https://connect.stripe.com/setup/acct_{driver_id}")
    assert "return=http://localhost:5173/payouts" in first.json()["url"]
    assert again.json() == first.json()
    assert [call for call in fake_stripe.calls if call[0] == "create_account"] == [
        ("create_account", driver_id)
    ]
    async with SessionLocal() as db:
        saved = (await db.scalars(select(DriverPayoutAccount))).one()
    assert saved.stripe_account_id == f"acct_{driver_id}"


async def test_onboarding_from_two_tabs_at_once(fake_stripe, monkeypatch):
    driver_id = await make_user("driver", True)

    async def other_tab_saves_first(user_id, email):
        account = await fake_stripe.create_driver_account(user_id, email)
        await make_payout_account(user_id)
        return account

    monkeypatch.setattr(stripe_api, "create_driver_account", other_tab_saves_first)

    response = client.post("/payouts/onboarding", headers=auth(driver_id))

    assert response.status_code == 200
    assert f"acct_{driver_id}" in response.json()["url"]


# Stripe dashboard


async def test_dashboard_link_once_onboarding_is_done(fake_stripe):
    driver_id = await make_user("driver", True)
    await make_payout_account(driver_id)

    response = client.post("/payouts/dashboard", headers=auth(driver_id))

    assert response.status_code == 200
    assert response.json() == {"url": f"https://connect.stripe.com/express/acct_{driver_id}"}


async def test_dashboard_before_starting_or_finishing(fake_stripe):
    driver_id = await make_user("driver", True)
    assert client.post("/payouts/dashboard", headers=auth(driver_id)).status_code == 409

    await make_payout_account(driver_id)
    fake_stripe.details_submitted = False
    assert client.post("/payouts/dashboard", headers=auth(driver_id)).status_code == 409


# who can use these


async def test_riders_have_no_payouts(fake_stripe):
    rider_id = await make_user("rider")

    assert client.get("/payouts/me", headers=auth(rider_id)).status_code == 403
    assert client.post("/payouts/onboarding", headers=auth(rider_id)).status_code == 403
    assert client.post("/payouts/dashboard", headers=auth(rider_id)).status_code == 403


def test_payouts_need_a_login():
    assert client.get("/payouts/me").status_code == 401
