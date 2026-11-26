from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from database import get_db
from models import DriverPayoutAccount, User
from schemas import LinkOut, PayoutStatusOut
from util import stripe_api
from util.auth import CurrentUser
from util.email import frontend_url

# Drivers are paid through Stripe Connect: each has a Stripe Express account, filled in on Stripe's
# own onboarding form, and every seat payment on their rides is sent to it (see routers/payments.py).
router = APIRouter(prefix="/payouts", tags=["payouts"])


def require_driver(user: User) -> None:
    if not user.is_driver:
        raise HTTPException(status_code=403, detail="Only drivers get paid out")


def is_active(account) -> bool:
    # Stripe can only send a driver money once their transfers capability is on
    return (account.capabilities or {}).get("transfers") == "active"


# the driver's Stripe account id if riders can pay them, otherwise None
async def active_payout_account(driver_id: str, db: AsyncSession) -> str | None:
    payout_account = await db.get(DriverPayoutAccount, driver_id)
    if payout_account is None:
        return None
    account = await stripe_api.get_account(payout_account.stripe_account_id)
    return account.id if is_active(account) else None


# whether the logged-in driver can be paid yet
@router.get("/me", response_model=PayoutStatusOut)
async def read_payout_status(
    user: CurrentUser, db: Annotated[AsyncSession, Depends(get_db)]
) -> PayoutStatusOut:
    require_driver(user)
    payout_account = await db.get(DriverPayoutAccount, user.id)
    if payout_account is None:
        return PayoutStatusOut(status="not_started")
    account = await stripe_api.get_account(payout_account.stripe_account_id)
    return PayoutStatusOut(status="active" if is_active(account) else "incomplete")


# start or continue setting up payouts: a link to Stripe's form, which sends them back to /payouts
@router.post("/onboarding", response_model=LinkOut)
async def start_onboarding(
    user: CurrentUser, db: Annotated[AsyncSession, Depends(get_db)]
) -> LinkOut:
    require_driver(user)
    payout_account = await db.get(DriverPayoutAccount, user.id)
    if payout_account is None:
        account = await stripe_api.create_driver_account(user.id, user.email)
        account_id = account.id
        db.add(DriverPayoutAccount(user_id=user.id, stripe_account_id=account_id))
        try:
            await db.commit()
        except IntegrityError:
            # a second tab saved it first; Stripe gave both the same account (same idempotency key)
            await db.rollback()
    else:
        account_id = payout_account.stripe_account_id
    return LinkOut(url=await stripe_api.onboarding_link(account_id, f"{frontend_url()}/payouts"))


# a link into the driver's Stripe dashboard, to see their balance and payouts or change bank details
@router.post("/dashboard", response_model=LinkOut)
async def open_dashboard(
    user: CurrentUser, db: Annotated[AsyncSession, Depends(get_db)]
) -> LinkOut:
    require_driver(user)
    unfinished = HTTPException(status_code=409, detail="Finish setting up payouts first")
    payout_account = await db.get(DriverPayoutAccount, user.id)
    if payout_account is None:
        raise unfinished
    account = await stripe_api.get_account(payout_account.stripe_account_id)
    # Stripe only opens the dashboard once the driver has filled in the onboarding form
    if not account.details_submitted:
        raise unfinished
    return LinkOut(url=await stripe_api.dashboard_link(account.id))
