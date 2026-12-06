"""Rating rules and averages, shared by the ratings and rides routes so they're defined once.

Nothing here knows about HTTP: the routes turn these answers into responses.
"""

from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import Select, Subquery, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from models import Rating, Ride, RideRegistration, User
from schemas import PendingRatingOut, RateablePersonOut, RatingOut, RatingRole, RatingStats


def to_stats(average: Decimal | float | None, count: int) -> RatingStats:
    # one decimal is all the stars on a card can show
    rounded = None if average is None else round(float(average), 1)
    return RatingStats(average=rounded, count=count)


def stats_subquery(role: RatingRole) -> Subquery:
    """Each user's average stars and number of ratings in this role, to join onto a list query."""
    return (
        select(
            Rating.ratee_id,
            func.avg(Rating.stars).label("average"),
            func.count().label("count"),
        )
        .where(Rating.ratee_role == role)
        .group_by(Rating.ratee_id)
        .subquery()
    )


async def user_stats(user_id: str, role: RatingRole, db: AsyncSession) -> RatingStats:
    """One user's average stars and number of ratings in this role."""
    query = select(func.avg(Rating.stars), func.count()).where(
        Rating.ratee_id == user_id, Rating.ratee_role == role
    )
    average, count = (await db.execute(query)).one()
    return to_stats(average, count)


async def find_rating(
    ride_id: str, rater_id: str, ratee_id: str, db: AsyncSession
) -> Rating | None:
    """The rating this rater gave this person on this ride, if they've given one."""
    return await db.scalar(
        select(Rating).where(
            Rating.ride_id == ride_id, Rating.rater_id == rater_id, Rating.ratee_id == ratee_id
        )
    )


async def rateable_people(
    ride: Ride, user_id: str, db: AsyncSession
) -> dict[str, RatingRole] | None:
    """Who this user may rate on this ride, mapped to that person's role on it.

    The driver rates each accepted rider. An accepted rider rates the driver and the other accepted
    riders on the same ride. Nobody rates themselves. Open at any time once accepted. Returns None
    if the user isn't on the ride (never was, or has cancelled).
    """
    riders = set(
        await db.scalars(
            select(RideRegistration.rider_id).where(RideRegistration.ride_id == ride.id)
        )
    )
    if user_id == ride.driver_id:
        return dict.fromkeys(riders, "rider")
    if user_id in riders:
        co_riders: dict[str, RatingRole] = dict.fromkeys(riders - {user_id}, "rider")
        return {ride.driver_id: "driver", **co_riders}
    return None


def _driver_first(role: RatingRole, username: str) -> tuple[bool, str]:
    """Sort key: the driver before the riders, then by username."""
    return role != "driver", username


async def people_to_rate(
    ride: Ride, user_id: str, db: AsyncSession
) -> list[RateablePersonOut] | None:
    """Everyone this user may rate on this ride, with their own rating of each.

    The driver first, then riders by username. Uses the same rule as saving a rating
    (`rateable_people`), so the list never shows anyone the user couldn't rate. Only the user's own
    ratings are included. Returns None if the user isn't on the ride.
    """
    rateable = await rateable_people(ride, user_id, db)
    if rateable is None:
        return None

    people = await db.scalars(select(User).where(User.id.in_(list(rateable))))
    given = await db.scalars(
        select(Rating).where(Rating.ride_id == ride.id, Rating.rater_id == user_id)
    )
    my_ratings = {rating.ratee_id: RatingOut.model_validate(rating) for rating in given}

    listed = [
        RateablePersonOut(
            user_id=person.id,
            username=person.username,
            role=rateable[person.id],
            my_rating=my_ratings.get(person.id),
        )
        for person in people
    ]
    listed.sort(key=lambda person: _driver_first(person.role, person.username))
    return listed


def _shared_rides(user_id: str) -> list[tuple[RatingRole, RatingRole, Select]]:
    """The people on this user's rides that have left, as one query per way they shared a ride.

    Each item is (this user's role, the other people's role, query); each query's rows are
    (ride id, departure time, other person's id, other person's username).
    """
    has_left = Ride.departure_time <= datetime.now(UTC)
    # this user's registration on the ride, and the other riders' registrations
    mine = aliased(RideRegistration)
    theirs = aliased(RideRegistration)
    columns = (Ride.id, Ride.departure_time, User.id, User.username)

    # this user drove: the other people are the accepted riders
    drove = (
        select(*columns)
        .join(theirs, theirs.ride_id == Ride.id)
        .join(User, User.id == theirs.rider_id)
        .where(Ride.driver_id == user_id, has_left)
    )
    # this user rode: the driver
    rode_with_driver = (
        select(*columns)
        .join(mine, mine.ride_id == Ride.id)
        .join(User, User.id == Ride.driver_id)
        .where(mine.rider_id == user_id, has_left)
    )
    # this user rode: the other accepted riders on the same ride
    rode_with_riders = (
        select(*columns)
        .join(mine, mine.ride_id == Ride.id)
        .join(theirs, theirs.ride_id == Ride.id)
        .join(User, User.id == theirs.rider_id)
        .where(mine.rider_id == user_id, theirs.rider_id != user_id, has_left)
    )
    return [
        ("driver", "rider", drove),
        ("rider", "driver", rode_with_driver),
        ("rider", "rider", rode_with_riders),
    ]


async def pending_ratings(user_id: str, db: AsyncSession) -> list[PendingRatingOut]:
    """Reminders: everyone on this user's rides that have left that they haven't rated yet.

    Rating is open from acceptance, but only rides that have left are listed, so nobody is
    reminded about a trip that hasn't happened. Newest ride first, then the driver before riders.
    """
    rated = await db.execute(
        select(Rating.ride_id, Rating.ratee_id).where(Rating.rater_id == user_id)
    )
    already_rated = {(ride_id, ratee_id) for ride_id, ratee_id in rated.all()}

    pending: list[PendingRatingOut] = []
    for your_role, their_role, query in _shared_rides(user_id):
        rows = await db.execute(query)
        for ride_id, departure_time, other_id, username in rows.all():
            if (ride_id, other_id) not in already_rated:
                pending.append(
                    PendingRatingOut(
                        ride_id=ride_id,
                        departure_time=departure_time,
                        user_id=other_id,
                        username=username,
                        role=their_role,
                        your_role=your_role,
                    )
                )

    # newest ride first, then the driver before riders by name (sorts are stable)
    pending.sort(key=lambda item: _driver_first(item.role, item.username))
    pending.sort(key=lambda item: item.departure_time, reverse=True)
    return pending
