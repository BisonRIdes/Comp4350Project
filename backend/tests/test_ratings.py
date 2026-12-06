from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from database import SessionLocal
from models import Rating
from tests.helpers import (
    RIDE_TIME,
    auth,
    client,
    make_rating,
    make_registration,
    make_request,
    make_ride,
    make_user,
)

pytestmark = pytest.mark.regression

NEXT_WEEK = datetime.now(UTC) + timedelta(days=7)


async def ride_with_rider(departure_time: datetime = RIDE_TIME) -> tuple[str, str, str]:
    """A ride with one accepted rider, by default one that already left.

    Returns (driver, rider, ride) ids.
    """
    driver_id = await make_user("driver", True)
    rider_id = await make_user("rider")
    ride_id = await make_ride(driver_id, departure_time=departure_time)
    await make_registration(ride_id, rider_id)
    return driver_id, rider_id, ride_id


def rate(ride_id: str, rater_id: str, ratee_id: str, stars: int = 5, **extra):
    """The rater rates someone on the ride (or changes their rating) through the API."""
    return client.put(
        f"/rides/{ride_id}/ratings/{ratee_id}",
        headers=auth(rater_id),
        json={"stars": stars, **extra},
    )


async def saved_ratings() -> list[Rating]:
    async with SessionLocal() as db:
        return list((await db.scalars(select(Rating))).all())


async def count_ratings() -> int:
    async with SessionLocal() as db:
        return await db.scalar(select(func.count()).select_from(Rating))


# save rating: creating


async def test_rider_rates_driver():
    driver_id, rider_id, ride_id = await ride_with_rider()

    response = rate(ride_id, rider_id, driver_id, stars=4)

    assert response.status_code == 201
    body = response.json()
    assert body["id"]
    assert body["ride_id"] == ride_id
    assert body["rater_id"] == rider_id
    assert body["ratee_id"] == driver_id
    assert body["ratee_role"] == "driver"
    assert body["stars"] == 4
    assert body["comment"] is None
    assert body["created_at"]
    assert body["updated_at"]


async def test_driver_rates_rider():
    driver_id, rider_id, ride_id = await ride_with_rider()

    response = rate(ride_id, driver_id, rider_id, stars=3)

    assert response.status_code == 201
    assert response.json()["ratee_role"] == "rider"
    assert response.json()["stars"] == 3


async def test_can_rate_before_the_ride_leaves():
    # e.g. the rider was rude in the chat before the trip
    driver_id, rider_id, ride_id = await ride_with_rider(departure_time=NEXT_WEEK)

    response = rate(ride_id, driver_id, rider_id, stars=1, comment="Rude in the chat")

    assert response.status_code == 201
    assert response.json()["comment"] == "Rude in the chat"


async def test_rating_saves_comment_trimmed():
    driver_id, rider_id, ride_id = await ride_with_rider()

    response = rate(ride_id, rider_id, driver_id, comment="  On time and friendly  ")

    assert response.status_code == 201
    assert response.json()["comment"] == "On time and friendly"


async def test_rating_blank_comment_is_saved_as_none():
    driver_id, rider_id, ride_id = await ride_with_rider()

    response = rate(ride_id, rider_id, driver_id, comment="   ")

    assert response.status_code == 201
    assert response.json()["comment"] is None


async def test_rating_null_comment_is_saved_as_none():
    driver_id, rider_id, ride_id = await ride_with_rider()

    response = rate(ride_id, rider_id, driver_id, comment=None)

    assert response.status_code == 201
    assert response.json()["comment"] is None


async def test_rating_ignores_rater_in_body():
    driver_id, rider_id, ride_id = await ride_with_rider()
    other_id = await make_user("other")

    response = client.put(
        f"/rides/{ride_id}/ratings/{driver_id}",
        headers=auth(rider_id),
        json={"stars": 5, "rater_id": other_id},
    )

    assert response.status_code == 201
    assert response.json()["rater_id"] == rider_id


async def test_same_people_can_rate_each_other_on_another_ride():
    driver_id, rider_id, ride_id = await ride_with_rider()
    other_ride_id = await make_ride(driver_id)
    await make_registration(other_ride_id, rider_id)

    first = rate(ride_id, rider_id, driver_id)
    second = rate(other_ride_id, rider_id, driver_id)

    assert first.status_code == 201
    assert second.status_code == 201
    assert await count_ratings() == 2


# save rating: changing


async def test_changing_a_rating_updates_it():
    driver_id, rider_id, ride_id = await ride_with_rider()
    created = rate(ride_id, rider_id, driver_id, stars=2, comment="Late").json()

    response = rate(ride_id, rider_id, driver_id, stars=5, comment="Turned out great")

    assert response.status_code == 200
    body = response.json()
    assert body["id"] == created["id"]
    assert body["stars"] == 5
    assert body["comment"] == "Turned out great"
    assert body["created_at"] == created["created_at"]
    first_saved = datetime.fromisoformat(created["updated_at"])
    assert datetime.fromisoformat(body["updated_at"]) >= first_saved
    assert await count_ratings() == 1


async def test_changing_a_rating_without_a_comment_removes_it():
    driver_id, rider_id, ride_id = await ride_with_rider()
    rate(ride_id, rider_id, driver_id, stars=4, comment="Nice")

    response = rate(ride_id, rider_id, driver_id, stars=4)

    assert response.status_code == 200
    assert response.json()["comment"] is None


async def test_average_uses_the_changed_rating():
    driver_id, rider_id, ride_id = await ride_with_rider()
    rate(ride_id, rider_id, driver_id, stars=1)

    rate(ride_id, rider_id, driver_id, stars=5)
    response = client.get(f"/users/{driver_id}/rating", headers=auth(rider_id))

    assert response.json()["as_driver"] == {"average": 5.0, "count": 1}


async def test_two_first_ratings_at_once(monkeypatch):
    driver_id, rider_id, ride_id = await ride_with_rider()
    original_commit = AsyncSession.commit

    async def other_tab_saves_first(session):
        # another tab creates the same rating after our check but before our save
        monkeypatch.setattr(AsyncSession, "commit", original_commit)
        await make_rating(ride_id, rider_id, driver_id, "driver", 2)
        await original_commit(session)

    monkeypatch.setattr(AsyncSession, "commit", other_tab_saves_first)

    response = rate(ride_id, rider_id, driver_id, stars=5)

    assert response.status_code == 409
    # the other tab's rating is kept, and there's still only one
    assert [rating.stars for rating in await saved_ratings()] == [2]


# save rating: refused


async def test_cant_rate_yourself():
    _, rider_id, ride_id = await ride_with_rider()

    response = rate(ride_id, rider_id, rider_id)

    assert response.status_code == 400
    assert await count_ratings() == 0


async def test_cant_rate_when_not_on_ride():
    driver_id, _, ride_id = await ride_with_rider()
    outsider_id = await make_user("outsider")

    response = rate(ride_id, outsider_id, driver_id)

    assert response.status_code == 403
    assert await count_ratings() == 0


async def test_pending_or_declined_rider_cant_rate():
    driver_id, _, ride_id = await ride_with_rider()
    pending_id = await make_user("pending")
    declined_id = await make_user("declined")
    await make_request(ride_id, pending_id)
    await make_request(ride_id, declined_id, status="declined")

    pending = rate(ride_id, pending_id, driver_id)
    declined = rate(ride_id, declined_id, driver_id)

    assert pending.status_code == 403
    assert declined.status_code == 403


async def test_cancelled_rider_cant_change_their_rating():
    driver_id = await make_user("driver", True)
    rider_id = await make_user("rider")
    ride_id = await make_ride(driver_id)
    # they rated the driver, then cancelled, which removed their registration
    await make_rating(ride_id, rider_id, driver_id, "driver", 3)

    response = rate(ride_id, rider_id, driver_id, stars=1)

    assert response.status_code == 403
    assert [rating.stars for rating in await saved_ratings()] == [3]


async def test_rider_rates_a_co_rider():
    _, rider_id, ride_id = await ride_with_rider()
    co_rider_id = await make_user("co_rider")
    await make_registration(ride_id, co_rider_id)

    response = rate(ride_id, rider_id, co_rider_id, stars=4, comment="Good company")

    assert response.status_code == 201
    assert response.json()["ratee_id"] == co_rider_id
    assert response.json()["ratee_role"] == "rider"


async def test_rider_cant_rate_a_rider_from_another_ride():
    driver_id, rider_id, ride_id = await ride_with_rider()
    other_ride_id = await make_ride(driver_id)
    stranger_id = await make_user("stranger")
    await make_registration(other_ride_id, stranger_id)

    # not on this ride, and this rider isn't on theirs
    on_my_ride = rate(ride_id, rider_id, stranger_id)
    on_their_ride = rate(other_ride_id, rider_id, stranger_id)

    assert on_my_ride.status_code == 403
    assert on_their_ride.status_code == 403
    assert await count_ratings() == 0


async def test_rider_cant_rate_a_co_rider_who_cancelled():
    _, rider_id, ride_id = await ride_with_rider()
    # was accepted, then cancelled, which removed their registration
    cancelled_id = await make_user("cancelled")

    response = rate(ride_id, rider_id, cancelled_id)

    assert response.status_code == 403
    assert await count_ratings() == 0


async def test_driver_cant_rate_someone_not_on_ride():
    driver_id, _, ride_id = await ride_with_rider()
    outsider_id = await make_user("outsider")

    response = rate(ride_id, driver_id, outsider_id)

    assert response.status_code == 403
    assert await count_ratings() == 0


@pytest.mark.parametrize("stars", [0, 6])
async def test_rating_stars_out_of_range(stars: int):
    driver_id, rider_id, ride_id = await ride_with_rider()

    response = rate(ride_id, rider_id, driver_id, stars=stars)

    assert response.status_code == 422


async def test_rating_comment_too_long():
    driver_id, rider_id, ride_id = await ride_with_rider()

    response = rate(ride_id, rider_id, driver_id, comment="x" * 501)

    assert response.status_code == 422


async def test_rating_ride_not_found():
    driver_id, rider_id, _ = await ride_with_rider()

    response = rate("nope", rider_id, driver_id)

    assert response.status_code == 404


async def test_rating_not_logged_in():
    driver_id, _, ride_id = await ride_with_rider()

    response = client.put(f"/rides/{ride_id}/ratings/{driver_id}", json={"stars": 5})

    assert response.status_code == 401


# my ratings on a ride


async def test_my_ratings_for_ride_lists_only_mine():
    driver_id, rider_id, ride_id = await ride_with_rider()
    second_rider_id = await make_user("second")
    await make_registration(ride_id, second_rider_id)
    rate(ride_id, driver_id, rider_id, stars=4)
    rate(ride_id, driver_id, second_rider_id, stars=2)
    rate(ride_id, rider_id, driver_id, stars=5)

    response = client.get(f"/rides/{ride_id}/ratings/mine", headers=auth(driver_id))

    assert response.status_code == 200
    given = {r["ratee_id"]: r["stars"] for r in response.json()}
    assert given == {rider_id: 4, second_rider_id: 2}


async def test_my_ratings_for_ride_empty():
    _, rider_id, ride_id = await ride_with_rider()

    response = client.get(f"/rides/{ride_id}/ratings/mine", headers=auth(rider_id))

    assert response.status_code == 200
    assert response.json() == []


async def test_my_ratings_for_ride_not_found():
    _, rider_id, _ = await ride_with_rider()

    response = client.get("/rides/nope/ratings/mine", headers=auth(rider_id))

    assert response.status_code == 404


async def test_my_ratings_for_ride_not_logged_in():
    _, _, ride_id = await ride_with_rider()

    response = client.get(f"/rides/{ride_id}/ratings/mine")

    assert response.status_code == 401


# people to rate on a ride


def people_to_rate(ride_id: str, user_id: str):
    return client.get(f"/rides/{ride_id}/ratings/people", headers=auth(user_id))


async def test_people_driver_sees_each_rider_by_name():
    driver_id = await make_user("driver", True)
    ride_id = await make_ride(driver_id, departure_time=NEXT_WEEK)
    zoe_id = await make_user("zoe")
    amy_id = await make_user("amy")
    await make_registration(ride_id, zoe_id)
    await make_registration(ride_id, amy_id)

    response = people_to_rate(ride_id, driver_id)

    assert response.status_code == 200
    assert response.json() == [
        {"user_id": amy_id, "username": "amy", "role": "rider", "my_rating": None},
        {"user_id": zoe_id, "username": "zoe", "role": "rider", "my_rating": None},
    ]


async def test_people_rider_sees_driver_then_co_riders():
    driver_id, rider_id, ride_id = await ride_with_rider()
    zoe_id = await make_user("zoe")
    amy_id = await make_user("amy")
    await make_registration(ride_id, zoe_id)
    await make_registration(ride_id, amy_id)

    response = people_to_rate(ride_id, rider_id)

    assert response.status_code == 200
    # the driver first, then the other riders by name, never themselves
    assert [(p["user_id"], p["role"]) for p in response.json()] == [
        (driver_id, "driver"),
        (amy_id, "rider"),
        (zoe_id, "rider"),
    ]


async def test_people_shows_my_rating_after_saving():
    driver_id, rider_id, ride_id = await ride_with_rider()
    rate(ride_id, driver_id, rider_id, stars=2, comment="Late")

    response = people_to_rate(ride_id, driver_id)

    my_rating = response.json()[0]["my_rating"]
    assert my_rating["stars"] == 2
    assert my_rating["comment"] == "Late"
    assert my_rating["rater_id"] == driver_id


async def test_people_never_shows_other_peoples_ratings():
    driver_id, rider_id, ride_id = await ride_with_rider()
    other_rider_id = await make_user("other_rider")
    await make_registration(ride_id, other_rider_id)
    # both riders rate the driver, and the other rider also rates this one;
    # only the asking rider's own rating may come back
    rate(ride_id, rider_id, driver_id, stars=5)
    rate(ride_id, other_rider_id, driver_id, stars=1)
    rate(ride_id, other_rider_id, rider_id, stars=2)

    as_rider = {p["user_id"]: p["my_rating"] for p in people_to_rate(ride_id, rider_id).json()}
    as_driver = people_to_rate(ride_id, driver_id).json()

    assert as_rider[driver_id]["stars"] == 5
    assert as_rider[other_rider_id] is None
    assert all(p["my_rating"] is None for p in as_driver)


async def test_people_only_shares_id_name_role_and_my_rating():
    _, rider_id, ride_id = await ride_with_rider()

    response = people_to_rate(ride_id, rider_id)

    assert set(response.json()[0]) == {"user_id", "username", "role", "my_rating"}


async def test_people_driver_without_riders_gets_empty_list():
    driver_id = await make_user("driver", True)
    ride_id = await make_ride(driver_id, departure_time=NEXT_WEEK)

    response = people_to_rate(ride_id, driver_id)

    assert response.status_code == 200
    assert response.json() == []


async def test_people_refused_when_not_on_ride():
    _, _, ride_id = await ride_with_rider()
    outsider_id = await make_user("outsider")

    response = people_to_rate(ride_id, outsider_id)

    assert response.status_code == 403
    assert "user_id" not in response.text


async def test_people_refused_for_driver_of_another_ride():
    _, _, ride_id = await ride_with_rider()
    other_driver_id = await make_user("other_driver", True)
    await make_ride(other_driver_id)

    response = people_to_rate(ride_id, other_driver_id)

    assert response.status_code == 403


async def test_people_refused_for_pending_or_declined_rider():
    _, _, ride_id = await ride_with_rider()
    pending_id = await make_user("pending")
    declined_id = await make_user("declined")
    await make_request(ride_id, pending_id)
    await make_request(ride_id, declined_id, status="declined")

    assert people_to_rate(ride_id, pending_id).status_code == 403
    assert people_to_rate(ride_id, declined_id).status_code == 403


async def test_people_refused_for_cancelled_rider():
    driver_id = await make_user("driver", True)
    rider_id = await make_user("rider")
    ride_id = await make_ride(driver_id)
    # they rated the driver, then cancelled, which removed their registration
    await make_rating(ride_id, rider_id, driver_id, "driver", 3)

    response = people_to_rate(ride_id, rider_id)

    assert response.status_code == 403


async def test_people_ride_not_found():
    _, rider_id, _ = await ride_with_rider()

    response = people_to_rate("nope", rider_id)

    assert response.status_code == 404


async def test_people_not_logged_in():
    _, _, ride_id = await ride_with_rider()

    response = client.get(f"/rides/{ride_id}/ratings/people")

    assert response.status_code == 401


# pending ratings (reminders for rides that have left)


async def test_pending_rider_sees_driver():
    driver_id, rider_id, ride_id = await ride_with_rider()

    response = client.get("/ratings/pending", headers=auth(rider_id))

    assert response.status_code == 200
    assert response.json() == [
        {
            "ride_id": ride_id,
            "departure_time": "2026-11-01T14:30:00Z",
            "user_id": driver_id,
            "username": "driver",
            "role": "driver",
            "your_role": "rider",
        }
    ]


async def test_pending_rider_sees_driver_then_co_riders():
    driver_id, rider_id, ride_id = await ride_with_rider()
    zoe_id = await make_user("zoe")
    amy_id = await make_user("amy")
    await make_registration(ride_id, zoe_id)
    await make_registration(ride_id, amy_id)

    response = client.get("/ratings/pending", headers=auth(rider_id))

    assert [(p["user_id"], p["role"], p["your_role"]) for p in response.json()] == [
        (driver_id, "driver", "rider"),
        (amy_id, "rider", "rider"),
        (zoe_id, "rider", "rider"),
    ]


async def test_pending_keeps_co_riders_after_rating_the_driver():
    # the ride stays a reminder, and still says this user rode, once only co-riders are left
    driver_id, rider_id, ride_id = await ride_with_rider()
    co_rider_id = await make_user("co_rider")
    await make_registration(ride_id, co_rider_id)

    rate(ride_id, rider_id, driver_id)
    response = client.get("/ratings/pending", headers=auth(rider_id))

    assert [(p["user_id"], p["your_role"]) for p in response.json()] == [(co_rider_id, "rider")]


async def test_pending_driver_sees_each_rider_by_name():
    driver_id = await make_user("driver", True)
    ride_id = await make_ride(driver_id)
    for name in ("zoe", "amy"):
        await make_registration(ride_id, await make_user(name))

    response = client.get("/ratings/pending", headers=auth(driver_id))

    assert [(p["username"], p["role"], p["your_role"]) for p in response.json()] == [
        ("amy", "rider", "driver"),
        ("zoe", "rider", "driver"),
    ]


async def test_pending_newest_ride_first():
    driver_id, rider_id, newer_ride_id = await ride_with_rider()
    older_ride_id = await make_ride(driver_id, departure_time=datetime(2026, 10, 1, tzinfo=UTC))
    await make_registration(older_ride_id, rider_id)

    response = client.get("/ratings/pending", headers=auth(rider_id))

    assert [p["ride_id"] for p in response.json()] == [newer_ride_id, older_ride_id]


async def test_pending_disappears_once_rated():
    driver_id, rider_id, ride_id = await ride_with_rider()

    rate(ride_id, rider_id, driver_id)
    response = client.get("/ratings/pending", headers=auth(rider_id))

    assert response.json() == []


async def test_pending_keeps_other_rides_with_the_same_person():
    driver_id, rider_id, ride_id = await ride_with_rider()
    other_ride_id = await make_ride(driver_id, departure_time=datetime(2026, 10, 1, tzinfo=UTC))
    await make_registration(other_ride_id, rider_id)

    rate(ride_id, rider_id, driver_id)
    response = client.get("/ratings/pending", headers=auth(rider_id))

    assert [p["ride_id"] for p in response.json()] == [other_ride_id]


async def test_pending_skips_rides_that_havent_left():
    # rating them is allowed, but nobody is reminded about a trip that hasn't happened
    driver_id, rider_id, _ = await ride_with_rider(departure_time=NEXT_WEEK)

    as_rider = client.get("/ratings/pending", headers=auth(rider_id))
    as_driver = client.get("/ratings/pending", headers=auth(driver_id))

    assert as_rider.json() == []
    assert as_driver.json() == []


async def test_pending_empty_when_not_on_any_ride():
    await ride_with_rider()
    outsider_id = await make_user("outsider")

    response = client.get("/ratings/pending", headers=auth(outsider_id))

    assert response.status_code == 200
    assert response.json() == []


async def test_pending_not_logged_in():
    response = client.get("/ratings/pending")

    assert response.status_code == 401


# user rating summary


async def test_user_rating_with_no_ratings():
    user_id = await make_user("new")

    response = client.get(f"/users/{user_id}/rating", headers=auth(user_id))

    assert response.status_code == 200
    assert response.json() == {
        "user_id": user_id,
        "as_driver": {"average": None, "count": 0},
        "as_rider": {"average": None, "count": 0},
        "recent_comments": [],
    }


async def test_user_rating_averages_driving_and_riding_apart():
    driver_id, rider_id, ride_id = await ride_with_rider()
    second_rider_id = await make_user("second")
    await make_registration(ride_id, second_rider_id)
    await make_rating(ride_id, rider_id, driver_id, "driver", 4)
    await make_rating(ride_id, second_rider_id, driver_id, "driver", 5)
    # the driver also rode in someone else's car once
    other_driver_id = await make_user("other_driver", True)
    other_ride_id = await make_ride(other_driver_id)
    await make_rating(other_ride_id, other_driver_id, driver_id, "rider", 2)

    response = client.get(f"/users/{driver_id}/rating", headers=auth(rider_id))

    body = response.json()
    assert body["as_driver"] == {"average": 4.5, "count": 2}
    assert body["as_rider"] == {"average": 2.0, "count": 1}


async def test_user_rating_rounds_to_one_decimal():
    driver_id = await make_user("driver", True)
    ride_id = await make_ride(driver_id)
    for i, stars in enumerate((5, 4, 4)):
        await make_rating(ride_id, await make_user(f"rider{i}"), driver_id, "driver", stars)

    response = client.get(f"/users/{driver_id}/rating", headers=auth(driver_id))

    # 13 / 3 = 4.333...
    assert response.json()["as_driver"] == {"average": 4.3, "count": 3}


async def test_user_rating_shows_latest_comments_without_who_wrote_them():
    driver_id = await make_user("driver", True)
    ride_id = await make_ride(driver_id)
    start = datetime(2026, 11, 2, tzinfo=UTC)
    for i in range(6):
        await make_rating(
            ride_id,
            await make_user(f"rider{i}"),
            driver_id,
            "driver",
            4,
            comment=f"comment {i}",
            saved_at=start + timedelta(hours=i),
        )
    # stars without a comment don't take up one of the spots
    await make_rating(
        ride_id,
        await make_user("quiet"),
        driver_id,
        "driver",
        5,
        saved_at=start + timedelta(days=1),
    )

    response = client.get(f"/users/{driver_id}/rating", headers=auth(driver_id))

    comments = response.json()["recent_comments"]
    assert [c["comment"] for c in comments] == [f"comment {i}" for i in (5, 4, 3, 2, 1)]
    assert set(comments[0]) == {"stars", "comment", "role", "updated_at"}
    assert comments[0]["role"] == "driver"
    assert comments[0]["stars"] == 4


async def driver_who_also_rode() -> str:
    """A driver with one comment about their driving and one about them as a rider; their id."""
    driver_id = await make_user("driver", True)
    ride_id = await make_ride(driver_id)
    await make_rating(
        ride_id, await make_user("rider"), driver_id, "driver", 5, comment="Great driver"
    )
    other_driver_id = await make_user("other_driver", True)
    other_ride_id = await make_ride(other_driver_id)
    await make_rating(
        other_ride_id, other_driver_id, driver_id, "rider", 2, comment="Late as a passenger"
    )
    return driver_id


async def test_user_rating_comments_as_a_driver_only():
    driver_id = await driver_who_also_rode()

    response = client.get(f"/users/{driver_id}/rating?role=driver", headers=auth(driver_id))

    body = response.json()
    assert [c["comment"] for c in body["recent_comments"]] == ["Great driver"]
    # the averages still cover both roles
    assert body["as_driver"]["count"] == 1
    assert body["as_rider"]["count"] == 1


async def test_user_rating_comments_as_a_rider_only():
    driver_id = await driver_who_also_rode()

    response = client.get(f"/users/{driver_id}/rating?role=rider", headers=auth(driver_id))

    assert [c["comment"] for c in response.json()["recent_comments"]] == ["Late as a passenger"]


async def test_user_rating_role_filter_isnt_crowded_out_by_the_other_role():
    driver_id = await make_user("driver", True)
    ride_id = await make_ride(driver_id)
    start = datetime(2026, 11, 2, tzinfo=UTC)
    await make_rating(
        ride_id,
        await make_user("rider"),
        driver_id,
        "driver",
        4,
        comment="Old but relevant",
        saved_at=start,
    )
    # five newer comments about them as a rider would fill every spot without the filter
    for i in range(5):
        other_driver_id = await make_user(f"other_driver{i}", True)
        await make_rating(
            await make_ride(other_driver_id),
            other_driver_id,
            driver_id,
            "rider",
            3,
            comment=f"as a rider {i}",
            saved_at=start + timedelta(days=i + 1),
        )

    response = client.get(f"/users/{driver_id}/rating?role=driver", headers=auth(driver_id))

    assert [c["comment"] for c in response.json()["recent_comments"]] == ["Old but relevant"]


async def test_user_rating_unknown_role():
    user_id = await make_user("someone")

    response = client.get(f"/users/{user_id}/rating?role=passenger", headers=auth(user_id))

    assert response.status_code == 422


async def test_user_rating_user_not_found():
    user_id = await make_user("someone")

    response = client.get("/users/nope/rating", headers=auth(user_id))

    assert response.status_code == 404


async def test_user_rating_not_logged_in():
    user_id = await make_user("someone")

    response = client.get(f"/users/{user_id}/rating")

    assert response.status_code == 401
