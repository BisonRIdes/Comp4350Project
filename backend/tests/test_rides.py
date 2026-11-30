from datetime import UTC, datetime

import pytest
from sqlalchemy import select

from database import SessionLocal
from models import Ride, RideRegistration, RideRequest
from schemas import Detour
from tests.helpers import (
    DETOUR_POINTS,
    POINT,
    auth,
    client,
    make_detour,
    make_rating,
    make_registration,
    make_ride,
    make_user,
)

pytestmark = pytest.mark.regression

TIME = "2026-11-01T14:30:00Z"

# list rides


async def test_list_rides_empty():
    user_id = await make_user("rider")

    response = client.get("/rides", headers=auth(user_id))

    assert response.status_code == 200
    assert response.json() == []


async def test_list_rides_returns_rides_soonest_first():
    driver_id = await make_user("driver", True)
    async with SessionLocal() as db:
        db.add(
            Ride(
                driver_id=driver_id,
                origin_point=POINT,
                departure_time=datetime(2026, 12, 1, 9, 0, tzinfo=UTC),
            )
        )
        db.add(
            Ride(
                driver_id=driver_id,
                origin_point=POINT,
                departure_time=datetime(2026, 11, 1, 9, 0, tzinfo=UTC),
            )
        )
        await db.commit()

    response = client.get("/rides", headers=auth(driver_id))

    assert response.status_code == 200
    times = [ride["departure_time"] for ride in response.json()]
    assert times == ["2026-11-01T09:00:00Z", "2026-12-01T09:00:00Z"]


async def test_list_rides_shows_seats_left():
    driver_id = await make_user("driver", True)
    taken_ride = await make_ride(driver_id, seats=2)
    await make_registration(taken_ride, await make_user("rider"))
    empty_ride = await make_ride(driver_id, seats=3)

    response = client.get("/rides", headers=auth(driver_id))

    seats_left = {ride["id"]: ride["seats_left"] for ride in response.json()}
    assert seats_left == {taken_ride: 1, empty_ride: 3}


async def test_list_rides_shows_driver_name():
    driver_id = await make_user("driver", True)
    other_driver_id = await make_user("other", True)
    ride_id = await make_ride(driver_id)
    other_ride_id = await make_ride(other_driver_id)

    response = client.get("/rides", headers=auth(driver_id))

    names = {ride["id"]: ride["driver_username"] for ride in response.json()}
    assert names == {ride_id: "driver", other_ride_id: "other"}


async def test_list_rides_shows_driver_rating():
    driver_id = await make_user("driver", True)
    new_driver_id = await make_user("new_driver", True)
    ride_id = await make_ride(driver_id)
    new_ride_id = await make_ride(new_driver_id)
    await make_rating(ride_id, await make_user("rider1"), driver_id, "driver", 4)
    await make_rating(ride_id, await make_user("rider2"), driver_id, "driver", 5)

    response = client.get("/rides", headers=auth(driver_id))

    ratings = {r["id"]: (r["driver_rating"], r["driver_rating_count"]) for r in response.json()}
    assert ratings == {ride_id: (4.5, 2), new_ride_id: (None, 0)}


async def test_list_rides_driver_rating_ignores_ratings_as_rider():
    driver_id = await make_user("driver", True)
    other_driver_id = await make_user("other", True)
    ride_id = await make_ride(driver_id)
    # the driver once rode with someone else and got 1 star as a rider
    other_ride_id = await make_ride(other_driver_id)
    await make_rating(other_ride_id, other_driver_id, driver_id, "rider", 1)

    response = client.get("/rides", headers=auth(driver_id))

    ride = next(ride for ride in response.json() if ride["id"] == ride_id)
    assert ride["driver_rating"] is None
    assert ride["driver_rating_count"] == 0


async def test_list_rides_not_logged_in():
    response = client.get("/rides")

    assert response.status_code == 401


# get ride


async def test_get_ride():
    driver_id = await make_user("driver", True)
    ride_id = await make_ride(driver_id, seats=3)
    rider_id = await make_user("rider")

    response = client.get(f"/rides/{ride_id}", headers=auth(rider_id))

    assert response.status_code == 200
    body = response.json()
    assert body["id"] == ride_id
    assert body["driver_id"] == driver_id
    assert body["driver_username"] == "driver"
    assert body["origin_point"] == POINT
    assert body["departure_time"] == TIME
    assert body["seats"] == 3


async def test_get_ride_shows_seats_left():
    driver_id = await make_user("driver", True)
    ride_id = await make_ride(driver_id, seats=1)
    rider_id = await make_user("rider")
    await make_registration(ride_id, rider_id)

    response = client.get(f"/rides/{ride_id}", headers=auth(rider_id))

    assert response.json()["seats_left"] == 0


async def test_get_ride_shows_driver_rating():
    driver_id = await make_user("driver", True)
    rider_id = await make_user("rider")
    ride_id = await make_ride(driver_id)
    await make_rating(ride_id, rider_id, driver_id, "driver", 3)

    response = client.get(f"/rides/{ride_id}", headers=auth(rider_id))

    assert response.json()["driver_rating"] == 3.0
    assert response.json()["driver_rating_count"] == 1


async def test_get_ride_not_found():
    user_id = await make_user("rider")

    response = client.get("/rides/nope", headers=auth(user_id))

    assert response.status_code == 404


# create ride


async def test_create_ride():
    driver_id = await make_user("driver", True)

    response = client.post(
        "/rides",
        json={"origin_point": POINT, "departure_time": TIME, "seats": 3, "price_cents": 500},
        headers=auth(driver_id),
    )

    assert response.status_code == 201
    body = response.json()
    assert body["id"]
    assert body["driver_id"] == driver_id
    assert body["origin_point"] == POINT
    assert body["seats"] == 3
    # nobody has been accepted onto a new ride yet
    assert body["seats_left"] == 3
    assert body["driver_username"] == "driver"
    async with SessionLocal() as db:
        assert len((await db.scalars(select(Ride))).all()) == 1


async def test_create_ride_shows_drivers_existing_rating():
    driver_id = await make_user("driver", True)
    earlier_ride_id = await make_ride(driver_id)
    await make_rating(earlier_ride_id, await make_user("rider"), driver_id, "driver", 5)

    response = client.post(
        "/rides",
        json={"origin_point": POINT, "departure_time": TIME},
        headers=auth(driver_id),
    )

    assert response.json()["driver_rating"] == 5.0
    assert response.json()["driver_rating_count"] == 1


async def test_create_ride_defaults_to_one_seat():
    driver_id = await make_user("driver", True)

    response = client.post(
        "/rides",
        json={"origin_point": POINT, "departure_time": TIME, "price_cents": 500},
        headers=auth(driver_id),
    )

    assert response.status_code == 201
    assert response.json()["seats"] == 1


async def test_create_ride_saves_the_price_per_seat():
    driver_id = await make_user("driver", True)

    response = client.post(
        "/rides",
        json={"origin_point": POINT, "departure_time": TIME, "price_cents": 500},
        headers=auth(driver_id),
    )

    assert response.status_code == 201
    assert response.json()["price_cents"] == 500


@pytest.mark.parametrize("price", [{}, {"price_cents": None}])
async def test_create_ride_needs_a_price(price):
    driver_id = await make_user("driver", True)

    response = client.post(
        "/rides",
        json={"origin_point": POINT, "departure_time": TIME, **price},
        headers=auth(driver_id),
    )

    assert response.status_code == 422


async def test_create_ride_price_below_stripes_minimum():
    driver_id = await make_user("driver", True)

    response = client.post(
        "/rides",
        json={"origin_point": POINT, "departure_time": TIME, "price_cents": 49},
        headers=auth(driver_id),
    )

    assert response.status_code == 422


async def test_create_ride_ignores_driver_id_in_body():
    driver_id = await make_user("driver", True)
    other_driver_id = await make_user("other", True)

    response = client.post(
        "/rides",
        json={
            "driver_id": other_driver_id,
            "origin_point": POINT,
            "departure_time": TIME,
            "price_cents": 500,
        },
        headers=auth(driver_id),
    )

    assert response.status_code == 201
    assert response.json()["driver_id"] == driver_id


async def test_create_ride_not_a_driver():
    rider_id = await make_user("rider", False)

    response = client.post(
        "/rides",
        json={"origin_point": POINT, "departure_time": TIME, "price_cents": 500},
        headers=auth(rider_id),
    )

    assert response.status_code == 403


async def test_create_ride_not_logged_in():
    response = client.post(
        "/rides", json={"origin_point": POINT, "departure_time": TIME, "price_cents": 500}
    )

    assert response.status_code == 401


async def test_create_ride_invalid_body():
    driver_id = await make_user("driver", True)

    response = client.post(
        "/rides",
        json={"origin_point": POINT, "departure_time": TIME, "seats": 0, "price_cents": 500},
        headers=auth(driver_id),
    )

    assert response.status_code == 422


# edit ride


async def test_edit_ride_seats_left_counts_accepted_riders():
    driver_id = await make_user("driver", True)
    ride_id = await make_ride(driver_id, seats=2)
    await make_registration(ride_id, await make_user("rider"))

    response = client.patch(f"/rides/{ride_id}", json={"seats": 4}, headers=auth(driver_id))

    assert response.json()["seats_left"] == 3
    assert response.json()["driver_username"] == "driver"


async def test_edit_ride_changes_only_sent_fields():
    driver_id = await make_user("driver", True)
    ride_id = await make_ride(driver_id, seats=2)

    response = client.patch(f"/rides/{ride_id}", json={"seats": 4}, headers=auth(driver_id))

    assert response.status_code == 200
    body = response.json()
    assert body["seats"] == 4
    assert body["origin_point"] == POINT
    assert body["departure_time"] == "2026-11-01T14:30:00Z"


async def test_edit_ride_changes_point_and_time():
    driver_id = await make_user("driver", True)
    ride_id = await make_ride(driver_id)
    new_point = {"type": "Point", "coordinates": [-97.0, 50.0]}

    response = client.patch(
        f"/rides/{ride_id}",
        json={"origin_point": new_point, "departure_time": "2026-11-02T08:00:00Z"},
        headers=auth(driver_id),
    )

    assert response.status_code == 200
    assert response.json()["origin_point"] == new_point
    assert response.json()["departure_time"] == "2026-11-02T08:00:00Z"


async def test_edit_ride_price():
    driver_id = await make_user("driver", True)
    ride_id = await make_ride(driver_id, price_cents=500)

    response = client.patch(f"/rides/{ride_id}", json={"price_cents": 650}, headers=auth(driver_id))

    assert response.status_code == 200
    assert response.json()["price_cents"] == 650


@pytest.mark.parametrize("field", ["origin_point", "departure_time", "seats", "price_cents"])
async def test_edit_ride_rejects_null(field):
    driver_id = await make_user("driver", True)
    ride_id = await make_ride(driver_id, price_cents=500)

    response = client.patch(f"/rides/{ride_id}", json={field: None}, headers=auth(driver_id))

    assert response.status_code == 422


async def test_edit_ride_not_found():
    driver_id = await make_user("driver", True)

    response = client.patch("/rides/nope", json={"seats": 2}, headers=auth(driver_id))

    assert response.status_code == 404


async def test_edit_someone_elses_ride():
    driver_id = await make_user("driver", True)
    other_driver_id = await make_user("other", True)
    ride_id = await make_ride(driver_id, seats=2)

    response = client.patch(f"/rides/{ride_id}", json={"seats": 4}, headers=auth(other_driver_id))

    assert response.status_code == 403
    async with SessionLocal() as db:
        assert (await db.get(Ride, ride_id)).seats == 2


async def test_edit_ride_empty_body():
    driver_id = await make_user("driver", True)
    ride_id = await make_ride(driver_id)

    response = client.patch(f"/rides/{ride_id}", json={}, headers=auth(driver_id))

    assert response.status_code == 422


async def test_edit_ride_negative_seats():
    driver_id = await make_user("driver", True)
    ride_id = await make_ride(driver_id)

    response = client.patch(f"/rides/{ride_id}", json={"seats": -1}, headers=auth(driver_id))

    assert response.status_code == 422


async def test_edit_ride_seats_below_accepted_riders_is_blocked():
    driver_id = await make_user("driver", True)
    ride_id = await make_ride(driver_id, seats=3)
    async with SessionLocal() as db:
        for name in ("rider1", "rider2"):
            rider_id = await make_user(name)
            db.add(RideRegistration(ride_id=ride_id, rider_id=rider_id))
        await db.commit()

    response = client.patch(f"/rides/{ride_id}", json={"seats": 1}, headers=auth(driver_id))

    assert response.status_code == 409
    async with SessionLocal() as db:
        assert (await db.get(Ride, ride_id)).seats == 3


async def test_edit_ride_seats_equal_to_accepted_riders():
    driver_id = await make_user("driver", True)
    rider_id = await make_user("rider")
    ride_id = await make_ride(driver_id, seats=3)
    async with SessionLocal() as db:
        db.add(RideRegistration(ride_id=ride_id, rider_id=rider_id))
        await db.commit()

    response = client.patch(f"/rides/{ride_id}", json={"seats": 1}, headers=auth(driver_id))

    assert response.status_code == 200
    assert response.json()["seats"] == 1


# delete ride


async def test_delete_ride():
    driver_id = await make_user("driver", True)
    ride_id = await make_ride(driver_id)

    response = client.delete(f"/rides/{ride_id}", headers=auth(driver_id))

    assert response.status_code == 204
    async with SessionLocal() as db:
        assert (await db.scalars(select(Ride))).all() == []


async def test_delete_ride_not_found():
    driver_id = await make_user("driver", True)

    response = client.delete("/rides/nope", headers=auth(driver_id))

    assert response.status_code == 404


async def test_delete_someone_elses_ride():
    driver_id = await make_user("driver", True)
    other_driver_id = await make_user("other", True)
    ride_id = await make_ride(driver_id)

    response = client.delete(f"/rides/{ride_id}", headers=auth(other_driver_id))

    assert response.status_code == 403
    async with SessionLocal() as db:
        assert len((await db.scalars(select(Ride))).all()) == 1


async def test_delete_ride_with_accepted_rider_is_blocked():
    driver_id = await make_user("driver", True)
    rider_id = await make_user("rider", False)
    ride_id = await make_ride(driver_id)
    async with SessionLocal() as db:
        db.add(RideRegistration(ride_id=ride_id, rider_id=rider_id))
        await db.commit()

    response = client.delete(f"/rides/{ride_id}", headers=auth(driver_id))

    assert response.status_code == 409
    async with SessionLocal() as db:
        assert len((await db.scalars(select(Ride))).all()) == 1


async def test_delete_ride_removes_pending_requests():
    driver_id = await make_user("driver", True)
    rider_id = await make_user("rider", False)
    ride_id = await make_ride(driver_id)
    async with SessionLocal() as db:
        db.add(RideRequest(ride_id=ride_id, rider_id=rider_id))
        await db.commit()

    response = client.delete(f"/rides/{ride_id}", headers=auth(driver_id))

    assert response.status_code == 204
    async with SessionLocal() as db:
        assert (await db.scalars(select(RideRequest))).all() == []
        assert (await db.scalars(select(Ride))).all() == []


# get detours


async def test_get_detours():
    driver_id = await make_user("driver", True)
    rider_id = await make_user("rider", False)
    ride_id = await make_ride(driver_id)
    await make_detour(ride_id, rider_id, DETOUR_POINTS[0])

    response = client.get(f"/rides/{ride_id}/detours", headers=auth(driver_id))

    assert response.status_code == 200
    body = response.json()
    assert body["ride_id"] == ride_id
    assert len(body["detours"]) == 1
    assert body["detours"][0]["owner_id"] == rider_id
    assert body["detours"][0]["detour_point"] == DETOUR_POINTS[0]


async def test_get_detours_multiple_detours_sorted():
    driver_id = await make_user("driver", True)
    rider_id = await make_user("rider", False)
    rider2_id = await make_user("rider2", False)
    ride_id = await make_ride(driver_id)
    await make_detour(ride_id, rider_id, DETOUR_POINTS[0])
    await make_detour(ride_id, rider2_id, DETOUR_POINTS[1])

    response = client.get(f"/rides/{ride_id}/detours", headers=auth(driver_id))

    assert response.status_code == 200
    body = response.json()
    assert body["ride_id"] == ride_id
    assert len(body["detours"]) == 2
    detourFar = Detour.model_validate(body["detours"][0])
    detourClose = Detour.model_validate(body["detours"][1])
    assert detourFar.detour_point.coordinates[0] == DETOUR_POINTS[1]["coordinates"][0]
    assert detourFar.detour_point.coordinates[1] == DETOUR_POINTS[1]["coordinates"][1]
    assert detourClose.detour_point.coordinates[0] == DETOUR_POINTS[0]["coordinates"][0]
    assert detourClose.detour_point.coordinates[1] == DETOUR_POINTS[0]["coordinates"][1]


async def test_get_detours_no_detours():
    driver_id = await make_user("driver", True)
    ride_id = await make_ride(driver_id)

    response = client.get(f"/rides/{ride_id}/detours", headers=auth(driver_id))

    assert response.status_code == 200
    body = response.json()
    assert body["ride_id"] == ride_id
    assert len(body["detours"]) == 0


async def test_get_detours_unauthorized():
    driver_id = await make_user("driver", True)
    rider_id = await make_user("riderA", False)
    other_rider_id = await make_user("riderB", False)
    ride_id = await make_ride(driver_id)
    await make_detour(ride_id, rider_id, DETOUR_POINTS[0])

    response = client.get(f"/rides/{ride_id}/detours", headers=auth(other_rider_id))

    assert response.status_code == 403


async def test_get_detours_nonexistent_ride():
    driver_id = await make_user("driver", True)
    rider_id = await make_user("rider", False)
    ride_id = await make_ride(driver_id)
    await make_detour(ride_id, rider_id, DETOUR_POINTS[0])

    response = client.get("/rides/999/detours", headers=auth(driver_id))

    assert response.status_code == 404
