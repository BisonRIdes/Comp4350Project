"""Request and response models shared by the API routers."""

import re
from datetime import datetime
from typing import Final, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from util.constants import (
    MAX_STARS,
    MESSAGE_LENGTH,
    MIN_PRICE_CENTS,
    MIN_STARS,
    PASSWORD_MAX_LENGTH,
    PASSWORD_MIN_LENGTH,
    RATING_COMMENT_LENGTH,
    STUDENT_EMAIL_DOMAIN,
    USERNAME_LENGTH,
)

# the role a rated person had on the ride
RatingRole = Literal["driver", "rider"]

EMAIL_REGEX: Final = r"(?<!\S)[^@\s]+@[^@\s]+\.[^@\s]+(?!\S)"
"""Matches an email address in the format `[username]@[domain].[root_domain]`.

- `(?<!\\S)`    : Matches the beginning of the e-mail (at the start of string or after whitespace).
- `[^@\\s]+`    : Matches one or more characters excluding '@' and whitespace (username).
- `@`           : Matches the literal '@' symbol separating the username and domain.
- `[^@\\s]+`    : Matches one or more characters excluding '@' and whitespace (domain).
- `\\.`         : Matches the literal '.' separating the domain and root domain.
- `[^@\\s]+`    : Matches one or more characters excluding '@' and whitespace (root domain).
- `(?!\\S)`     : Matches the end of the e-mail (at the end of string or before whitespace)

Example valid matches:
    `user@example.com`
    `john.doe@university.ca`
    `student@mail.example.org`

**Note:** This regex validates the general structure of an email address,
but does not guarantee full compliance with email address standards.
"""


class GeoJSONPoint(BaseModel):
    """A GeoJSON point, stored as [longitude, latitude]."""

    type: Literal["Point"]
    coordinates: list[float] = Field(min_length=2, max_length=2)  # [lng, lat]


class RatingStats(BaseModel):
    """A user's average stars in one role and how many ratings it's based on."""

    # None until someone rates them, rounded to one decimal
    average: float | None
    count: int


class RideOut(BaseModel):
    """A ride as returned by the API."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    driver_id: str
    driver_username: str
    origin_point: GeoJSONPoint
    departure_time: datetime
    seats: int
    price_cents: int | None
    # seats not yet taken by accepted riders, whether they've paid or not
    seats_left: int
    # what riders said about this driver, across all their rides
    driver_rating: float | None
    driver_rating_count: int


class CreateRideBody(BaseModel):
    """Request body for posting a ride. The driver is whoever is logged in."""

    origin_point: GeoJSONPoint
    departure_time: datetime
    seats: int = Field(default=1, ge=1)
    # price per seat in cents, e.g. 500 for $5.00
    price_cents: int = Field(ge=MIN_PRICE_CENTS)


class UpdateRideBody(BaseModel):
    """Request body for editing a ride. Only the fields sent are changed."""

    origin_point: GeoJSONPoint | None = None
    departure_time: datetime | None = None
    seats: int | None = Field(default=None, ge=0)
    price_cents: int | None = Field(default=None, ge=MIN_PRICE_CENTS)

    # None only means "not sent". An explicit null would wipe the price or break a required column
    @field_validator("*")
    @classmethod
    def must_not_be_null(cls, value: object) -> object:
        if value is None:
            raise ValueError("Can't be null. Leave the field out to keep it the same")
        return value


class RideRequestOut(BaseModel):
    """A ride request as returned by the API"""

    model_config = ConfigDict(from_attributes=True)

    id: str
    ride_id: str
    rider_id: str
    status: Literal["pending", "accepted", "declined"]
    detour_point: GeoJSONPoint | None = None


class CreateRideRequestBody(BaseModel):
    """Request body for creating a ride request"""

    detour_point: GeoJSONPoint


class RideRegistrationOut(BaseModel):
    """A ride registration as returned by the API"""

    model_config = ConfigDict(from_attributes=True)

    ride_id: str
    rider_id: str


class Detour(BaseModel):
    """information about a single detour"""

    owner_id: str
    detour_point: GeoJSONPoint


class RideDetoursOut(BaseModel):
    """information about detours associated with a ride"""

    model_config = ConfigDict(from_attributes=True)

    ride_id: str
    detours: list[Detour]


class RideRequestDetailsOut(RideRequestOut):
    """A ride request with who asked, who drives, and when and where the ride leaves."""

    rider_username: str
    driver_username: str
    departure_time: datetime
    origin_point: GeoJSONPoint


class UpdatesOut(BaseModel):
    """Everything the page needs to refresh for one user."""

    pending_requests: list[RideRequestDetailsOut]
    request_updates: list[RideRequestDetailsOut]
    # people from rides that have left that this user hasn't rated yet (GET /ratings/pending)
    ratings_to_rate: int


class PayoutStatusOut(BaseModel):
    """Whether a driver's payouts are set up."""

    # not_started: no Stripe account yet. incomplete: Stripe still needs details from them.
    # active: Stripe can send them money, so riders can pay for seats on their rides.
    status: Literal["not_started", "incomplete", "active"]


class LinkOut(BaseModel):
    """A one-time Stripe link for the browser to open."""

    url: str


class SaveRatingBody(BaseModel):
    """Request body for rating someone on a ride, or changing that rating.

    The rater is whoever is logged in, and the person rated is in the URL.
    """

    stars: int = Field(ge=MIN_STARS, le=MAX_STARS)
    comment: str | None = Field(default=None, max_length=RATING_COMMENT_LENGTH)

    @field_validator("comment")
    @classmethod
    def blank_comment_is_none(cls, comment: str | None) -> str | None:
        # an empty comment box shouldn't show up as an empty review
        if comment is None:
            return None
        return comment.strip() or None


class RatingOut(BaseModel):
    """A rating as returned by the API."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    ride_id: str
    rater_id: str
    ratee_id: str
    ratee_role: RatingRole
    stars: int
    comment: str | None
    created_at: datetime
    # when the stars or comment last changed
    updated_at: datetime


class RateablePersonOut(BaseModel):
    """Someone the logged-in user can rate on a ride, and how they've rated them so far.

    Only the user id, username and role: never their email or other people's ratings of them.
    """

    user_id: str
    username: str
    # their role on the ride
    role: RatingRole
    # the logged-in user's own rating of them on this ride, or None if not rated yet
    my_rating: RatingOut | None


class PendingRatingOut(BaseModel):
    """Someone the logged-in user shared a ride with and hasn't rated yet."""

    ride_id: str
    departure_time: datetime
    user_id: str
    username: str
    # their role on that ride
    role: RatingRole
    # the logged-in user's own role on that ride ("You drove" or "You rode")
    your_role: RatingRole


class RatingComment(BaseModel):
    """A comment someone left with their rating. Who wrote it isn't shown."""

    stars: int
    comment: str
    # the rated user's role on that ride
    role: RatingRole
    # when the rating was last changed
    updated_at: datetime


class UserRatingOut(BaseModel):
    """How a user has been rated as a driver and as a rider."""

    user_id: str
    as_driver: RatingStats
    as_rider: RatingStats
    # most recently changed first
    recent_comments: list[RatingComment]


class PaymentOut(BaseModel):
    """A rider's payment for their seat."""

    request_id: str
    ride_id: str
    # None when the ride has no price, so there's nothing to pay
    amount_cents: int | None
    # "processing": paid in the browser, waiting for Stripe's webhook to confirm it
    status: Literal["unpaid", "processing", "paid"]
    # only while unpaid: lets Stripe's payment form in the browser take the card for this payment
    client_secret: str | None = None


def check_strong_password(password: str) -> str:
    """Raise a ValueError naming every rule the password is missing, or return it unchanged."""
    # Each rule is (pattern the password must contain, what to call it in the error).
    rules = [
        (r"[A-Z]", "an uppercase letter"),
        (r"[a-z]", "a lowercase letter"),
        (r"[0-9]", "a number"),
        (r"[^A-Za-z0-9]", "a symbol"),
    ]
    missing = [name for pattern, name in rules if not re.search(pattern, password)]
    if missing:
        raise ValueError(f"Password needs {', '.join(missing)}")
    return password


class CreateUserRequest(BaseModel):
    """Request body for creating a user account. Since account created cannot be driver by default,
    `is_driver` is defaulted to `False` on creation."""

    ## Important: Pydantic Regex's engine does not support look-around, so enforcing model-config to use python-re is important
    model_config = ConfigDict(regex_engine="python-re")

    username: str = Field(min_length=3, max_length=USERNAME_LENGTH)
    # basic format check; avoids needing the email-validator dependency
    email: str = Field(max_length=255, pattern=EMAIL_REGEX)
    password: str = Field(min_length=PASSWORD_MIN_LENGTH, max_length=PASSWORD_MAX_LENGTH)
    is_driver: bool = False

    @field_validator("email")
    @classmethod
    def must_be_student_email(cls, email: str) -> str:
        # Compare the whole domain so lookalikes like "x@evil-myumanitoba.ca" are rejected.
        # Lowercase it so the same student can't sign up twice with different capitals.
        email = email.lower()
        if email.rsplit("@", 1)[1] != STUDENT_EMAIL_DOMAIN:
            raise ValueError(f"Use your @{STUDENT_EMAIL_DOMAIN} student email")
        return email

    @field_validator("password")
    @classmethod
    def must_be_strong_password(cls, password: str) -> str:
        return check_strong_password(password)


class UpdateUserRequest(BaseModel):
    """Request body for editing your own account. Only the fields sent are changed.
    Changing the password also needs `current_password`."""

    username: str | None = Field(default=None, min_length=3, max_length=USERNAME_LENGTH)
    is_driver: bool | None = None
    current_password: str | None = None
    new_password: str | None = Field(
        default=None, min_length=PASSWORD_MIN_LENGTH, max_length=PASSWORD_MAX_LENGTH
    )

    @field_validator("new_password")
    @classmethod
    def must_be_strong_password(cls, password: str | None) -> str | None:
        return None if password is None else check_strong_password(password)


class VerifyEmailBody(BaseModel):
    """The token from the link in the verification email."""

    token: str


class ResendVerificationBody(BaseModel):
    """The email to send a new verification link to."""

    email: str


class UserResponse(BaseModel):
    """Represents the response model containing a user's public account information."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    username: str
    email: str
    is_driver: bool
    is_verified: bool


class LoginBody(BaseModel):
    """Email and password for logging in."""

    email: str
    password: str


class LoginResponse(BaseModel):
    """A login token and the account it belongs to. Send the token as `Authorization: Bearer`."""

    access_token: str
    token_type: Literal["bearer"] = "bearer"
    user: UserResponse


class CreatePersonalChatRequest(BaseModel):
    rider_id: str | None = None


class ChatParticipant(BaseModel):
    id: str
    username: str


class Chat(BaseModel):
    id: str
    ride_id: str
    type: str
    participant_ids: list[str]
    participants: list[ChatParticipant]
    origin_point: GeoJSONPoint | None = None
    departure_time: datetime | None = None


class SendMessageRequest(BaseModel):
    content: str = Field(min_length=1, json_schema_extra={"maxLength": MESSAGE_LENGTH})


class ChatMessage(BaseModel):
    id: str
    chat_id: str
    sender_id: str
    content: str
    created_at: str


class MessagePage(BaseModel):
    """A page of messages and an optional cursor for older messages."""

    messages: list[ChatMessage]
    next_cursor: str | None
