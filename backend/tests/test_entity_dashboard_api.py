"""Entity dashboard (HA-06): organisation summary, per-staff activity and the staff filter on the records list.
Strictly scoped to one organisation; the per-staff breakdown is for entity admins (and platform admins)."""

import uuid
from datetime import UTC, date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.models import (
    CorrectionReason,
    MemberRole,
    MemberStatus,
    Organization,
    OrganizationMember,
    OrganizationStatus,
    RecordCategory,
    ServiceRecord,
    User,
    UserRole,
)
from tests.auth_helpers import add_member, add_user, csrf, login
from tests.factories import make_org, make_vehicle

NOW = datetime.now(UTC)


def dashboard(org: Organization | uuid.UUID) -> str:
    return f"/api/v1/organizations/{getattr(org, 'id', org)}/dashboard"


def activity(org: Organization | uuid.UUID) -> str:
    return f"/api/v1/organizations/{getattr(org, 'id', org)}/staff-activity"


def search(org: Organization) -> str:
    return f"/api/v1/organizations/{org.id}/records/search"


def record(
    db: Session, vehicle, org: Organization, staff: User, *, days_ago: int, odometer_km: int,
    service_date: date = date(2026, 1, 15), flagged: bool = False, corrects: ServiceRecord | None = None,
    notes: str | None = None,
) -> ServiceRecord:
    """Records added in one test transaction share now(), and the table is append-only, so created_at is set
    before the insert: activity order is then fully determined."""
    row = ServiceRecord(
        vehicle_id=vehicle.id, organization_id=org.id, staff_id=staff.id, organization_name=org.name,
        staff_name=staff.full_name, category=RecordCategory.MAINTENANCE, work_codes=["OIL_CHANGE"],
        odometer_km=odometer_km, service_date=service_date, is_mileage_flagged=flagged, notes=notes,
        corrects_record_id=corrects.id if corrects else None,
        correction_reason=CorrectionReason.ODOMETER if corrects else None, created_at=NOW - timedelta(days=days_ago),
    )
    db.add(row)
    db.flush()
    return row


@pytest.fixture
def world(db: Session) -> dict:
    """Falcon Bay Auto Care (Dubai): admin Mariam, staff Arjun and Joseph (no records yet) and Khalid, whose account
    is deleted after he submitted. Oasis Line Motors (Abu Dhabi) has its own staff member and record."""
    falcon = make_org(db, name="Falcon Bay Auto Care")
    oasis = make_org(db, name="Oasis Line Motors")
    oasis.emirate = "Abu Dhabi"
    mariam = add_user(db, "mariam@example.ae", full_name="Mariam Al Hashimi")
    arjun = add_user(db, "arjun@example.ae", full_name="Arjun Nair")
    joseph = add_user(db, "joseph@example.ae", full_name="Joseph Santos")
    khalid = add_user(db, "khalid@example.ae", full_name="Khalid Al Mansoori")
    fatima = add_user(db, "fatima@example.ae", full_name="Fatima Al Zaabi")
    add_member(db, falcon, mariam, MemberRole.ENTITY_ADMIN)
    add_member(db, falcon, arjun, MemberRole.ENTITY_STAFF)
    add_member(db, falcon, joseph, MemberRole.ENTITY_STAFF)
    add_member(db, falcon, khalid, MemberRole.ENTITY_STAFF)
    add_member(db, oasis, fatima, MemberRole.ENTITY_STAFF)

    cruiser = make_vehicle(db, "JTMHX01J5M4012345")
    patrol = make_vehicle(db, "JN8AY2NY4K9012345")
    camry = make_vehicle(db, "JTNBK3EK6N3012345")
    records = {
        "arjun_cruiser": record(db, cruiser, falcon, arjun, days_ago=90, odometer_km=20_000, service_date=date(2026, 1, 10)),
        "arjun_patrol": record(db, patrol, falcon, arjun, days_ago=5, odometer_km=88_300, flagged=True),
        "mariam_cruiser": record(db, cruiser, falcon, mariam, days_ago=40, odometer_km=45_000, service_date=date(2026, 6, 1)),
        "khalid_patrol": record(db, patrol, falcon, khalid, days_ago=60, odometer_km=95_000, service_date=date(2026, 3, 1)),
        "fatima_camry": record(db, camry, oasis, fatima, days_ago=1, odometer_km=40_500, notes="Oasis private note"),
    }
    records["arjun_fix"] = record(db, patrol, falcon, arjun, days_ago=2, odometer_km=98_300, corrects=records["arjun_patrol"])
    # Khalid's account is deleted: his records keep his name snapshot and lose staff_id (ON DELETE SET NULL).
    db.execute(delete(User).where(User.id == khalid.id))
    db.expire_all()
    return {"falcon": falcon, "oasis": oasis, "mariam": mariam, "arjun": arjun, "joseph": joseph, "fatima": fatima,
            "records": records}


def ids(response) -> set[str]:
    assert response.status_code == 200, response.text
    return {item["id"] for item in response.json()["items"]}


def record_ids(world: dict, *names: str) -> set[str]:
    return {str(world["records"][name].id) for name in names}


# --- summary ---------------------------------------------------------------------------------------------------


def test_staff_dashboard_summarises_the_organisation_and_their_own_work(client: TestClient, world: dict) -> None:
    login(client, "arjun@example.ae")
    response = client.get(dashboard(world["falcon"]))
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["organization"] == {
        "id": str(world["falcon"].id), "name": "Falcon Bay Auto Care", "kind": "workshop", "emirate": "Dubai",
        "status": "approved",
    }
    assert body["viewer_role"] == "entity_staff"
    totals = body["totals"]
    assert {k: totals[k] for k in ("records", "originals", "corrections", "mileage_flags", "vehicles")} == {
        "records": 5, "originals": 4, "corrections": 1, "mileage_flags": 1, "vehicles": 2,
    }  # Oasis's record is never counted
    assert totals["submitted_last_30_days"] == 2  # Arjun's flagged record and his correction
    assert totals["active_members"] == 3  # Mariam, Arjun, Joseph (Khalid's membership went with his account)
    assert totals["last_submitted_at"] is not None
    mine = body["mine"]
    assert {k: mine[k] for k in ("records", "originals", "corrections", "mileage_flags")} == {
        "records": 3, "originals": 2, "corrections": 1, "mileage_flags": 1,
    }
    assert "private note" not in response.text


def test_admin_and_platform_admin_dashboards(client: TestClient, db: Session, world: dict) -> None:
    login(client, "mariam@example.ae")
    body = client.get(dashboard(world["falcon"])).json()
    assert body["viewer_role"] == "entity_admin" and body["mine"]["records"] == 1

    add_user(db, "root@example.ae", role=UserRole.PLATFORM_ADMIN)
    login(client, "root@example.ae")
    body = client.get(dashboard(world["oasis"])).json()
    assert body["viewer_role"] == "platform_admin" and body["mine"] is None
    assert body["organization"]["emirate"] == "Abu Dhabi" and body["totals"]["records"] == 1


def test_empty_and_pending_organisation(client: TestClient, db: Session) -> None:
    pending = make_org(db, name="Sand Dune Garage", status=OrganizationStatus.PENDING)
    pending.emirate = "Sharjah"
    owner = add_user(db, "owner@example.ae", full_name="Omar Haddad")
    add_member(db, pending, owner, MemberRole.ENTITY_ADMIN)
    login(client, owner.email)
    body = client.get(dashboard(pending)).json()
    assert body["organization"]["status"] == "pending" and body["organization"]["emirate"] == "Sharjah"
    assert body["totals"] == {
        "records": 0, "originals": 0, "corrections": 0, "mileage_flags": 0, "last_submitted_at": None, "vehicles": 0,
        "submitted_last_30_days": 0, "active_members": 1,
    }
    items = client.get(activity(pending)).json()["items"]
    assert [(i["full_name"], i["records"], i["role"]) for i in items] == [("Omar Haddad", 0, "entity_admin")]


# --- staff activity ----------------------------------------------------------------------------------------------


def test_admin_reviews_activity_per_staff_member(client: TestClient, world: dict) -> None:
    login(client, "mariam@example.ae")
    response = client.get(activity(world["falcon"]))
    assert response.status_code == 200, response.text
    rows = [
        (i["full_name"], i["role"], i["member_status"], i["records"], i["originals"], i["corrections"], i["mileage_flags"])
        for i in response.json()["items"]
    ]
    # Most recent activity first; members without submissions last.
    assert rows == [
        ("Arjun Nair", "entity_staff", "active", 3, 2, 1, 1),
        ("Mariam Al Hashimi", "entity_admin", "active", 1, 1, 0, 0),
        ("Khalid Al Mansoori", None, None, 1, 1, 0, 0),  # deleted account: name snapshot, no id
        ("Joseph Santos", "entity_staff", "active", 0, 0, 0, 0),
    ]
    items = response.json()["items"]
    assert items[0]["staff_id"] == str(world["arjun"].id)
    assert items[2]["staff_id"] is None
    assert items[3]["last_submitted_at"] is None
    assert "Fatima" not in response.text


def test_former_member_keeps_their_activity(client: TestClient, db: Session, world: dict) -> None:
    """A member who left (inactive membership) still appears with their submissions and status."""
    membership = db.query(OrganizationMember).filter_by(user_id=world["arjun"].id).one()
    membership.status = MemberStatus.INACTIVE
    db.flush()
    login(client, "mariam@example.ae")
    arjun = next(i for i in client.get(activity(world["falcon"])).json()["items"] if i["full_name"] == "Arjun Nair")
    assert arjun["member_status"] == "inactive" and arjun["records"] == 3


def test_staff_cannot_see_the_per_staff_breakdown(client: TestClient, world: dict) -> None:
    login(client, "arjun@example.ae")
    response = client.get(activity(world["falcon"]))
    assert response.status_code == 403 and response.json()["error"]["code"] == "forbidden"


def test_platform_admin_sees_any_organisations_activity(client: TestClient, db: Session, world: dict) -> None:
    add_user(db, "root@example.ae", role=UserRole.PLATFORM_ADMIN)
    login(client, "root@example.ae")
    items = client.get(activity(world["oasis"])).json()["items"]
    assert [(i["full_name"], i["records"]) for i in items] == [("Fatima Al Zaabi", 1)]


# --- records list filtered by staff member -----------------------------------------------------------------------


def test_records_filter_by_staff_member(client: TestClient, world: dict) -> None:
    login(client, "mariam@example.ae")
    url = search(world["falcon"])
    assert ids(client.get(url, params={"staff_id": str(world["arjun"].id)})) == record_ids(
        world, "arjun_cruiser", "arjun_patrol", "arjun_fix"
    )
    assert ids(client.get(url, params={"staff_id": str(world["arjun"].id), "record_type": "correction"})) == record_ids(
        world, "arjun_fix"
    )
    assert ids(client.get(url, params={"staff_id": str(world["arjun"].id), "flagged": "true"})) == record_ids(
        world, "arjun_patrol"
    )
    assert ids(client.get(url, params={"staff_id": str(world["joseph"].id)})) == set()
    # Another organisation's staff id under Falcon's URL finds nothing of theirs.
    assert ids(client.get(url, params={"staff_id": str(world["fatima"].id)})) == set()
    # A deleted account's records stay listed under the name snapshot.
    deleted = client.get(url, params={"staff": "Khalid"}).json()["items"]
    assert [(i["staff_name"], i["odometer_km"]) for i in deleted] == [("Khalid Al Mansoori", 95_000)]


def test_staff_see_every_record_of_their_organisation(client: TestClient, world: dict) -> None:
    """Scoping decision: entity staff see all of their organisation's records, not only their own."""
    login(client, "arjun@example.ae")
    everything = ids(client.get(search(world["falcon"]), params={"page_size": 100}))
    assert everything == record_ids(world, "arjun_cruiser", "arjun_patrol", "arjun_fix", "mariam_cruiser", "khalid_patrol")
    assert ids(client.get(search(world["falcon"]), params={"staff_id": str(world["mariam"].id)})) == record_ids(
        world, "mariam_cruiser"
    )


def test_records_paging_and_validation(client: TestClient, world: dict) -> None:
    login(client, "mariam@example.ae")
    url = search(world["falcon"])
    first = client.get(url, params={"page_size": 2, "page": 1}).json()
    third = client.get(url, params={"page_size": 2, "page": 3}).json()
    assert first["total"] == 5 and len(first["items"]) == 2 and len(third["items"]) == 1
    for params in ({"page_size": 1000}, {"page": 0}, {"page": 10**9}, {"staff_id": "not-a-uuid"}):
        assert client.get(url, params=params).status_code == 422, params


# --- permissions -------------------------------------------------------------------------------------------------


def test_guests_get_401(client: TestClient, world: dict) -> None:
    for url in (dashboard(world["falcon"]), activity(world["falcon"])):
        response = client.get(url)
        assert response.status_code == 401 and response.json()["error"]["code"] == "not_authenticated"


@pytest.mark.parametrize("email", ["consumer@example.ae", "fatima@example.ae", "inactive@example.ae"])
def test_outsiders_are_refused(client: TestClient, db: Session, world: dict, email: str) -> None:
    """A consumer, another organisation's staff and a former (inactive) member get 403 everywhere."""
    if email == "consumer@example.ae":
        add_user(db, email)
    elif email == "inactive@example.ae":
        add_member(db, world["falcon"], add_user(db, email), MemberRole.ENTITY_ADMIN).status = MemberStatus.INACTIVE
        db.flush()
    login(client, email)
    for url in (dashboard(world["falcon"]), activity(world["falcon"]), search(world["falcon"])):
        response = client.get(url, params={"staff_id": str(world["arjun"].id)})
        assert response.status_code == 403, f"{url} -> {response.status_code}"
        assert response.json()["error"]["code"] == "forbidden"
        assert "Arjun" not in response.text


def test_unknown_organisation_is_404(client: TestClient, world: dict) -> None:
    login(client, "mariam@example.ae")
    for url in (dashboard(uuid.uuid4()), activity(uuid.uuid4())):
        response = client.get(url)
        assert response.status_code == 404 and response.json()["error"]["code"] == "organization_not_found"


def test_dashboard_is_read_only(client: TestClient, world: dict) -> None:
    login(client, "mariam@example.ae")
    for url in (dashboard(world["falcon"]), activity(world["falcon"])):
        for method in ("POST", "PATCH", "DELETE"):
            assert client.request(method, url, headers=csrf(client)).status_code == 405, f"{method} {url}"
