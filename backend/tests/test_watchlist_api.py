"""HA-04 consumer watchlist: watch/unwatch VINs and get an alert when a watched VIN gains a record."""

from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import MemberRole, Notification, Organization, User, Vehicle, Watchlist
from app.services.watchlist import MAX_WATCHES_PER_USER
from tests.auth_helpers import add_member, add_user, csrf, login
from tests.factories import make_org, make_record, make_user, make_vehicle

WATCHLIST = "/api/v1/me/watchlist"
# A VIN nobody has recorded (the 2023 Nissan Sunny from the UAE demo data).
UNRECORDED_VIN = "MDHBN7AD0P0012345"
RECORDED_VIN = "JTDBR32E720123456"


@pytest.fixture
def consumer(db: Session) -> User:
    return add_user(db, "mariam@example.ae", full_name="Mariam Al Suwaidi")


@pytest.fixture
def consumer_client(client: TestClient, consumer: User) -> TestClient:
    login(client, consumer.email)
    return client


# --- watching ------------------------------------------------------------------------------------------------


def test_consumer_watches_a_vin_with_no_history_yet(consumer_client: TestClient, db: Session) -> None:
    response = consumer_client.post(WATCHLIST, json={"vin": UNRECORDED_VIN}, headers=csrf(consumer_client))

    assert response.status_code == 201
    item = response.json()
    assert item["vin"] == UNRECORDED_VIN
    assert item["record_count"] == 0
    assert item["latest_service_date"] is None
    assert item["notifications_enabled"] is True
    # Watching creates the vehicle row so records can attach to it later.
    assert db.scalar(select(Vehicle).where(Vehicle.vin == UNRECORDED_VIN)) is not None


def test_watching_does_not_invent_a_history_on_the_public_timeline(consumer_client: TestClient) -> None:
    """The timeline must still say "no history yet" so the page keeps offering Watch and hides the PDF."""
    consumer_client.post(WATCHLIST, json={"vin": UNRECORDED_VIN}, headers=csrf(consumer_client))

    timeline = consumer_client.get(f"/api/v1/vehicles/{UNRECORDED_VIN}/timeline").json()
    assert timeline["vehicle"] is None
    assert timeline["records"] == []


def test_watching_a_recorded_vin_reuses_its_vehicle(consumer_client: TestClient, db: Session) -> None:
    vehicle = make_vehicle(db, vin=RECORDED_VIN)
    make_record(db, vehicle, make_org(db), make_user(db))

    item = consumer_client.post(WATCHLIST, json={"vin": RECORDED_VIN}, headers=csrf(consumer_client)).json()

    assert item["record_count"] == 1
    assert db.scalar(select(func.count()).select_from(Vehicle).where(Vehicle.vin == RECORDED_VIN)) == 1
    assert db.scalar(select(Watchlist.vehicle_id)) == vehicle.id


def test_a_lowercase_or_spaced_vin_is_normalized_before_it_is_stored(consumer_client: TestClient) -> None:
    response = consumer_client.post(WATCHLIST, json={"vin": "mdhbn7ad0p-0012345"}, headers=csrf(consumer_client))

    assert response.status_code == 201
    assert response.json()["vin"] == UNRECORDED_VIN
    assert consumer_client.get(f"{WATCHLIST}/mdhbn7ad0p-0012345").json()["watching"] is True


def test_an_invalid_vin_is_refused(consumer_client: TestClient) -> None:
    response = consumer_client.post(WATCHLIST, json={"vin": "NOT-A-VIN"}, headers=csrf(consumer_client))

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_vin"


def test_watching_the_same_vin_twice_is_refused(consumer_client: TestClient) -> None:
    consumer_client.post(WATCHLIST, json={"vin": UNRECORDED_VIN}, headers=csrf(consumer_client))
    again = consumer_client.post(WATCHLIST, json={"vin": UNRECORDED_VIN}, headers=csrf(consumer_client))

    assert again.status_code == 409
    assert again.json()["error"]["code"] == "already_watching"


def test_the_watch_limit_is_enforced(consumer_client: TestClient, consumer: User, db: Session) -> None:
    for index in range(MAX_WATCHES_PER_USER):
        vehicle = make_vehicle(db, vin=f"JTDBR32E72{index:07d}")
        db.add(Watchlist(user_id=consumer.id, vehicle_id=vehicle.id))
    db.flush()

    response = consumer_client.post(WATCHLIST, json={"vin": UNRECORDED_VIN}, headers=csrf(consumer_client))

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "watch_limit_reached"


# --- reading -------------------------------------------------------------------------------------------------


def test_the_watchlist_shows_vehicle_facts_and_record_counts(
    consumer_client: TestClient, consumer: User, db: Session
) -> None:
    vehicle = make_vehicle(db, vin=RECORDED_VIN)
    org, staff = make_org(db), make_user(db)
    make_record(db, vehicle, org, staff, odometer_km=40_000)
    db.add(Watchlist(user_id=consumer.id, vehicle_id=vehicle.id))
    db.flush()

    body = consumer_client.get(WATCHLIST).json()

    assert body["total"] == 1
    item = body["items"][0]
    assert item["vin"] == RECORDED_VIN
    assert (item["make"], item["model"], item["model_year"]) == ("Toyota", "Corolla", 2019)
    assert item["record_count"] == 1
    assert item["latest_service_date"] == "2026-01-15"
    # The record predates the watch, so it is history, not something to alert about.
    assert item["new_record_count"] == 0


def test_the_watchlist_is_newest_first(consumer_client: TestClient, consumer: User, db: Session) -> None:
    # created_at is the DB's now(), which is constant inside the test's single transaction, so set it here.
    older = make_vehicle(db, vin=RECORDED_VIN)
    newer = make_vehicle(db, vin=UNRECORDED_VIN)
    db.add(Watchlist(user_id=consumer.id, vehicle_id=older.id, created_at=datetime(2026, 4, 1, tzinfo=UTC)))
    db.add(Watchlist(user_id=consumer.id, vehicle_id=newer.id, created_at=datetime(2026, 4, 9, tzinfo=UTC)))
    db.flush()

    vins = [item["vin"] for item in consumer_client.get(WATCHLIST).json()["items"]]
    assert vins == [UNRECORDED_VIN, RECORDED_VIN]


def test_the_status_route_answers_for_a_vin_that_is_not_watched(consumer_client: TestClient) -> None:
    status = consumer_client.get(f"{WATCHLIST}/{UNRECORDED_VIN}").json()
    assert status == {"vin": UNRECORDED_VIN, "watching": False, "notifications_enabled": True}


# --- unwatching ----------------------------------------------------------------------------------------------


def test_unwatching_removes_the_vin_but_keeps_the_vehicle(consumer_client: TestClient, db: Session) -> None:
    consumer_client.post(WATCHLIST, json={"vin": UNRECORDED_VIN}, headers=csrf(consumer_client))

    response = consumer_client.delete(f"{WATCHLIST}/{UNRECORDED_VIN}", headers=csrf(consumer_client))

    assert response.status_code == 204
    assert consumer_client.get(WATCHLIST).json()["total"] == 0
    assert db.scalar(select(Vehicle).where(Vehicle.vin == UNRECORDED_VIN)) is not None


def test_unwatching_a_vin_you_do_not_watch_is_404(consumer_client: TestClient) -> None:
    response = consumer_client.delete(f"{WATCHLIST}/{UNRECORDED_VIN}", headers=csrf(consumer_client))

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_watching"


# --- alerts on/off -------------------------------------------------------------------------------------------


def test_alerts_can_be_switched_off_and_on_again(consumer_client: TestClient) -> None:
    consumer_client.post(WATCHLIST, json={"vin": UNRECORDED_VIN}, headers=csrf(consumer_client))

    off = consumer_client.patch(
        f"{WATCHLIST}/{UNRECORDED_VIN}", json={"notifications_enabled": False}, headers=csrf(consumer_client)
    )
    assert off.status_code == 200
    assert off.json()["vin"] == UNRECORDED_VIN
    assert off.json()["notifications_enabled"] is False
    assert consumer_client.get(f"{WATCHLIST}/{UNRECORDED_VIN}").json()["notifications_enabled"] is False
    assert consumer_client.get(WATCHLIST).json()["items"][0]["notifications_enabled"] is False

    on = consumer_client.patch(
        f"{WATCHLIST}/{UNRECORDED_VIN.lower()}", json={"notifications_enabled": True}, headers=csrf(consumer_client)
    )
    assert on.status_code == 200
    assert on.json()["notifications_enabled"] is True


def test_switching_alerts_needs_a_real_boolean(consumer_client: TestClient) -> None:
    consumer_client.post(WATCHLIST, json={"vin": UNRECORDED_VIN}, headers=csrf(consumer_client))

    response = consumer_client.patch(
        f"{WATCHLIST}/{UNRECORDED_VIN}", json={"notifications_enabled": "no"}, headers=csrf(consumer_client)
    )
    assert response.status_code == 422


def test_switching_alerts_on_a_vin_you_do_not_watch_is_404(consumer_client: TestClient) -> None:
    response = consumer_client.patch(
        f"{WATCHLIST}/{UNRECORDED_VIN}", json={"notifications_enabled": False}, headers=csrf(consumer_client)
    )
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_watching"


def test_switching_alerts_off_through_the_api_stops_notifications(
    client: TestClient, consumer: User, db: Session
) -> None:
    workshop = make_org(db, name="Oasis Line Motors")
    login(client, consumer.email)
    client.post(WATCHLIST, json={"vin": UNRECORDED_VIN}, headers=csrf(client))
    client.patch(f"{WATCHLIST}/{UNRECORDED_VIN}", json={"notifications_enabled": False}, headers=csrf(client))
    client.post("/api/v1/auth/logout", headers=csrf(client))

    submit_record_as_staff(client, db, workshop, UNRECORDED_VIN)

    assert db.scalar(select(func.count()).select_from(Notification)) == 0


# --- access control ------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", ""), ("POST", ""), ("GET", f"/{UNRECORDED_VIN}"), ("PATCH", f"/{UNRECORDED_VIN}"),
        ("DELETE", f"/{UNRECORDED_VIN}"),
    ],
)
def test_guests_cannot_reach_the_watchlist(client: TestClient, method: str, path: str) -> None:
    response = client.request(method, f"{WATCHLIST}{path}", json={"vin": UNRECORDED_VIN}, headers=csrf(client))

    assert response.status_code == 401


def test_one_users_watchlist_is_invisible_to_another(client: TestClient, consumer: User, db: Session) -> None:
    vehicle = make_vehicle(db, vin=RECORDED_VIN)
    db.add(Watchlist(user_id=consumer.id, vehicle_id=vehicle.id))
    other = add_user(db, "omar@example.ae", full_name="Omar Haddad")
    db.flush()
    login(client, other.email)

    assert client.get(WATCHLIST).json() == {"items": [], "total": 0}
    assert client.get(f"{WATCHLIST}/{RECORDED_VIN}").json()["watching"] is False
    # ...and they cannot change or remove someone else's watch.
    assert client.patch(
        f"{WATCHLIST}/{RECORDED_VIN}", json={"notifications_enabled": False}, headers=csrf(client)
    ).status_code == 404
    assert client.delete(f"{WATCHLIST}/{RECORDED_VIN}", headers=csrf(client)).status_code == 404
    assert db.scalar(select(Watchlist.notifications_enabled).where(Watchlist.user_id == consumer.id)) is True


def test_a_state_changing_call_without_the_csrf_header_is_refused(consumer_client: TestClient) -> None:
    response = consumer_client.post(WATCHLIST, json={"vin": UNRECORDED_VIN})

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "csrf_failed"


# --- alerts --------------------------------------------------------------------------------------------------


@pytest.fixture
def workshop(db: Session) -> Organization:
    return make_org(db, name="Falcon Bay Auto Care")


def submit_record_as_staff(client: TestClient, db: Session, workshop: Organization, vin: str) -> None:
    """Sign in as the workshop's staff and post a record, then sign back out."""
    staff = add_user(db, "arjun@example.ae", full_name="Arjun Nair")
    add_member(db, workshop, staff, MemberRole.ENTITY_STAFF)
    login(client, staff.email)
    response = client.post(
        f"/api/v1/organizations/{workshop.id}/records",
        json={
            "vin": vin, "category": "maintenance", "work_codes": ["AC_SERVICE"],
            "odometer_km": 52_000, "service_date": "2026-04-11",
        },
        headers=csrf(client),
    )
    assert response.status_code == 201, response.text
    client.post("/api/v1/auth/logout", headers=csrf(client))


def test_a_new_record_on_a_watched_vin_notifies_the_watcher(
    client: TestClient, consumer: User, workshop: Organization, db: Session
) -> None:
    vehicle = make_vehicle(db, vin=RECORDED_VIN)
    db.add(Watchlist(user_id=consumer.id, vehicle_id=vehicle.id))
    db.flush()

    submit_record_as_staff(client, db, workshop, RECORDED_VIN)

    notification = db.scalar(select(Notification).where(Notification.user_id == consumer.id))
    assert notification is not None
    assert notification.event_type == "record.added"
    assert notification.payload["vin"] == RECORDED_VIN
    assert notification.read_at is None
    # Consumer-safe payload: no notes, no staff names.
    assert set(notification.payload) == {"vin", "record_id"}


def test_watching_through_the_api_then_a_record_lands_in_the_inbox(
    client: TestClient, consumer: User, workshop: Organization, db: Session
) -> None:
    """End to end: watch a VIN with no history, a workshop records it, the watcher's inbox shows the alert."""
    login(client, consumer.email)
    assert client.post(WATCHLIST, json={"vin": UNRECORDED_VIN}, headers=csrf(client)).status_code == 201
    client.post("/api/v1/auth/logout", headers=csrf(client))

    submit_record_as_staff(client, db, workshop, UNRECORDED_VIN)

    login(client, consumer.email)
    inbox = client.get("/api/v1/notifications").json()
    assert inbox["unread_count"] == 1
    assert inbox["items"][0]["event_type"] == "record.added"
    assert inbox["items"][0]["vin"] == UNRECORDED_VIN
    # The VIN now has a history, so the timeline answers with the vehicle.
    assert client.get(f"/api/v1/vehicles/{UNRECORDED_VIN}/timeline").json()["vehicle"] is not None


def test_the_new_record_shows_up_as_new_on_the_watchlist(
    client: TestClient, consumer: User, consumer_client: TestClient, workshop: Organization, db: Session
) -> None:
    # The watch must predate the record; now() is constant in the test transaction, so set it explicitly.
    vehicle = make_vehicle(db, vin=RECORDED_VIN)
    db.add(Watchlist(user_id=consumer.id, vehicle_id=vehicle.id, created_at=datetime(2026, 1, 1, tzinfo=UTC)))
    db.flush()

    submit_record_as_staff(client, db, workshop, RECORDED_VIN)

    login(consumer_client, consumer.email)
    item = consumer_client.get(WATCHLIST).json()["items"][0]
    assert item["record_count"] == 1
    assert item["new_record_count"] == 1


def test_nobody_watching_means_no_notifications(
    client: TestClient, workshop: Organization, db: Session
) -> None:
    make_vehicle(db, vin=RECORDED_VIN)

    submit_record_as_staff(client, db, workshop, RECORDED_VIN)

    assert db.scalar(select(func.count()).select_from(Notification)) == 0


def test_a_watcher_with_alerts_switched_off_is_not_notified(
    client: TestClient, consumer: User, workshop: Organization, db: Session
) -> None:
    vehicle = make_vehicle(db, vin=RECORDED_VIN)
    db.add(Watchlist(user_id=consumer.id, vehicle_id=vehicle.id, notifications_enabled=False))
    db.flush()

    submit_record_as_staff(client, db, workshop, RECORDED_VIN)

    assert db.scalar(select(func.count()).select_from(Notification)) == 0


def test_watchers_of_another_vin_are_not_notified(
    client: TestClient, consumer: User, workshop: Organization, db: Session
) -> None:
    other_vehicle = make_vehicle(db, vin=UNRECORDED_VIN)
    db.add(Watchlist(user_id=consumer.id, vehicle_id=other_vehicle.id))
    make_vehicle(db, vin=RECORDED_VIN)
    db.flush()

    submit_record_as_staff(client, db, workshop, RECORDED_VIN)

    assert db.scalar(select(func.count()).select_from(Notification)) == 0
