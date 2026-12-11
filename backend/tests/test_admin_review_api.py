"""Platform-admin review (HA-05): flagged records queue, corrections (dispute) trail and audit log browser.
Permissions, filters, pagination, validation, redaction and read-only behaviour."""

import uuid
from datetime import UTC, date, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import (
    AuditEvent,
    CorrectionReason,
    MemberRole,
    Organization,
    OrganizationKind,
    OrganizationStatus,
    ServiceRecord,
    User,
    UserRole,
    Vehicle,
)
from tests.auth_helpers import add_member, add_user, csrf, login, new_password

FLAGS = "/api/v1/admin/review/flagged-records"
CORRECTIONS = "/api/v1/admin/review/corrections"
AUDIT = "/api/v1/admin/audit-events"
AUDIT_OPTIONS = "/api/v1/admin/audit-events/options"
ALL_READS = (FLAGS, CORRECTIONS, AUDIT, AUDIT_OPTIONS)

PATROL = "JN8AY2NY4K9012345"
CAMRY = "JTNBK3EK6N3012345"


def at(month: int, day: int, hour: int = 8) -> datetime:
    return datetime(2026, month, day, hour, 0, tzinfo=UTC)


def add_org(db: Session, name: str, emirate: str, kind: OrganizationKind = OrganizationKind.WORKSHOP) -> Organization:
    org = Organization(
        name=name, kind=kind, registration_number=f"TL-{uuid.uuid4().hex[:8].upper()}", emirate=emirate,
        status=OrganizationStatus.APPROVED,
    )
    db.add(org)
    db.flush()
    return org


def add_record(
    db: Session, vehicle: Vehicle, org: Organization, staff: User, *, service_date: date, odometer_km: int,
    created_at: datetime, flagged: bool = False, corrects: ServiceRecord | None = None,
    reason: CorrectionReason = CorrectionReason.ODOMETER,
) -> ServiceRecord:
    record = ServiceRecord(
        vehicle_id=vehicle.id, organization_id=org.id, staff_id=staff.id, organization_name=org.name,
        staff_name=staff.full_name, category="maintenance", work_codes=["OIL_CHANGE"], odometer_km=odometer_km,
        service_date=service_date, is_mileage_flagged=flagged, created_at=created_at,
        corrects_record_id=corrects.id if corrects else None, correction_reason=reason if corrects else None,
    )
    db.add(record)
    db.flush()
    return record


def add_event(
    db: Session, actor: User | None, action: str, target_type: str, target_id: object, details: dict,
    created_at: datetime,
) -> AuditEvent:
    event = AuditEvent(
        actor_id=actor.id if actor else None, actor_label=actor.email if actor else "deleted@sijil.demo",
        action=action, target_type=target_type, target_id=str(target_id), details=details, created_at=created_at,
    )
    db.add(event)
    db.flush()
    return event


@pytest.fixture
def admin(client: TestClient, db: Session) -> User:
    user = add_user(db, "admin@sijil.demo", full_name="Mariam Al Hashimi", role=UserRole.PLATFORM_ADMIN)
    login(client, user.email)
    return user


@pytest.fixture
def history(db: Session) -> dict:
    """Falcon Bay (Dubai) flags a rollback on the Patrol; Oasis Line (Abu Dhabi) flags a back-dated Camry reading
    and then corrects it."""
    falcon = add_org(db, "Falcon Bay Auto Care", "Dubai")
    oasis = add_org(db, "Oasis Line Motors", "Abu Dhabi", OrganizationKind.DEALERSHIP)
    staff = add_user(db, "arjun.nair@sijil.demo", full_name="Arjun Nair")
    patrol = Vehicle(vin=PATROL, make="Nissan", model="Patrol", model_year=2019)
    camry = Vehicle(vin=CAMRY, make="Toyota", model="Camry", model_year=2022)
    db.add_all([patrol, camry])
    db.flush()
    patrol_ok = add_record(db, patrol, falcon, staff, service_date=date(2026, 1, 10), odometer_km=50_000,
                           created_at=at(1, 10))
    patrol_drop = add_record(db, patrol, falcon, staff, service_date=date(2026, 2, 10), odometer_km=40_000,
                             created_at=at(2, 10), flagged=True)
    camry_ok = add_record(db, camry, oasis, staff, service_date=date(2026, 3, 1), odometer_km=30_000,
                          created_at=at(3, 1))
    camry_late = add_record(db, camry, oasis, staff, service_date=date(2026, 2, 1), odometer_km=35_000,
                            created_at=at(3, 5), flagged=True)
    camry_fix = add_record(db, camry, oasis, staff, service_date=date(2026, 2, 1), odometer_km=25_000,
                           created_at=at(3, 6), corrects=camry_late)
    return {
        "falcon": falcon, "oasis": oasis, "patrol_ok": patrol_ok, "patrol_drop": patrol_drop, "camry_ok": camry_ok,
        "camry_late": camry_late, "camry_fix": camry_fix,
    }


def ids(response) -> list[str]:
    assert response.status_code == 200, response.text
    return [item["id"] for item in response.json()["items"]]


# --- access control ---------------------------------------------------------------------------------------------


@pytest.mark.parametrize("member_role", [None, MemberRole.ENTITY_STAFF, MemberRole.ENTITY_ADMIN])
def test_only_platform_admins_can_review(client: TestClient, db: Session, member_role) -> None:
    user = add_user(db, "khalid@sijil.demo")
    if member_role:
        add_member(db, add_org(db, "Sand Dune Garage", "Sharjah"), user, member_role)
    login(client, user.email)
    for path in ALL_READS:
        response = client.get(path)
        assert response.status_code == 403, path
        assert response.json()["error"]["code"] == "forbidden"


def test_review_requires_sign_in(client: TestClient) -> None:
    for path in ALL_READS:
        response = client.get(path)
        assert response.status_code == 401, path
        assert response.json()["error"]["code"] == "not_authenticated"


# --- flagged records queue --------------------------------------------------------------------------------------


def test_flagged_queue_lists_flagged_records_newest_first(client: TestClient, admin: User, history: dict) -> None:
    response = client.get(FLAGS)
    assert ids(response) == [str(history["camry_late"].id), str(history["patrol_drop"].id)]
    body = response.json()
    assert (body["total"], body["page"], body["page_size"]) == (2, 1, 20)

    camry, patrol = body["items"]
    assert patrol["vin"] == PATROL
    assert patrol["emirate"] == "Dubai"
    assert patrol["organization_name"] == "Falcon Bay Auto Care"
    assert patrol["staff_name"] == "Arjun Nair"
    assert patrol["earlier_max_km"] == 50_000
    assert patrol["later_min_km"] is None
    assert patrol["flag_reasons"] == ["rollback"]
    assert patrol["corrected_by"] is None

    # The correction replaces the flagged record, so it is left out of the record's own context.
    assert camry["emirate"] == "Abu Dhabi"
    assert camry["later_min_km"] == 30_000
    assert camry["flag_reasons"] == ["backdated"]
    assert camry["corrected_by"] == {
        "id": str(history["camry_fix"].id), "service_date": "2026-02-01", "odometer_km": 25_000,
        "correction_reason": "odometer", "is_mileage_flagged": False, "created_at": "2026-03-06T08:00:00Z",
    }

    assert ids(client.get(FLAGS, params={"order": "asc"})) == [str(history["patrol_drop"].id),
                                                                 str(history["camry_late"].id)]


@pytest.mark.parametrize(
    ("params", "expected"),
    [
        ({"emirate": "Dubai"}, ["patrol_drop"]),
        ({"emirate": "Sharjah"}, []),
        ({"vin": "jn8 ay2"}, ["patrol_drop"]),
        ({"organization": "oasis"}, ["camry_late"]),
        ({"corrected": "true"}, ["camry_late"]),
        ({"corrected": "false"}, ["patrol_drop"]),
        ({"flag_type": "rollback"}, ["patrol_drop"]),
        ({"flag_type": "backdated"}, ["camry_late"]),
        ({"date_from": "2026-02-05"}, ["patrol_drop"]),
        ({"date_to": "2026-02-05"}, ["camry_late"]),
        ({"date_from": "2026-02-01", "date_to": "2026-02-01"}, ["camry_late"]),
        ({"record_type": "correction"}, []),
        ({"record_type": "original", "emirate": "Abu Dhabi"}, ["camry_late"]),
    ],
)
def test_flagged_queue_filters(client: TestClient, admin: User, history: dict, params: dict, expected: list) -> None:
    assert ids(client.get(FLAGS, params=params)) == [str(history[name].id) for name in expected]


def test_flagged_queue_filters_by_organization_id(client: TestClient, admin: User, history: dict) -> None:
    response = client.get(FLAGS, params={"organization_id": str(history["falcon"].id)})
    assert ids(response) == [str(history["patrol_drop"].id)]


def test_flagged_queue_pages(client: TestClient, admin: User, history: dict) -> None:
    first = client.get(FLAGS, params={"page_size": 1})
    second = client.get(FLAGS, params={"page_size": 1, "page": 2})
    past_end = client.get(FLAGS, params={"page_size": 1, "page": 3})
    assert ids(first) == [str(history["camry_late"].id)]
    assert ids(second) == [str(history["patrol_drop"].id)]
    assert ids(past_end) == []
    assert past_end.json()["total"] == 2


def test_flagged_queue_includes_records_of_deleted_organizations(
    client: TestClient, admin: User, db: Session, history: dict
) -> None:
    db.delete(history["falcon"])
    db.flush()
    db.expire_all()
    item = next(i for i in client.get(FLAGS).json()["items"] if i["vin"] == PATROL)
    assert item["organization_id"] is None
    assert item["emirate"] is None
    assert item["organization_name"] == "Falcon Bay Auto Care"


# --- corrections (dispute trail) ----------------------------------------------------------------------------------


def test_corrections_show_the_original_next_to_the_correction(client: TestClient, admin: User, history: dict) -> None:
    response = client.get(CORRECTIONS)
    assert ids(response) == [str(history["camry_fix"].id)]
    item = response.json()["items"][0]
    assert item["vin"] == CAMRY
    assert item["emirate"] == "Abu Dhabi"
    assert item["correction_reason"] == "odometer"
    assert item["corrected_by_id"] is None
    assert item["original"]["id"] == str(history["camry_late"].id)
    assert (item["original"]["odometer_km"], item["original"]["is_mileage_flagged"]) == (35_000, True)
    assert (item["correction"]["odometer_km"], item["correction"]["is_mileage_flagged"]) == (25_000, False)


@pytest.mark.parametrize(
    ("params", "found"),
    [
        ({"reason": "odometer"}, True),
        ({"reason": "service_date"}, False),
        ({"original_flagged": "true"}, True),
        ({"original_flagged": "false"}, False),
        ({"emirate": "Abu Dhabi"}, True),
        ({"emirate": "Dubai"}, False),
        ({"vin": "N3012345"}, True),
        ({"organization": "falcon"}, False),
        ({"date_from": "2026-03-06", "date_to": "2026-03-06"}, True),
        ({"date_to": "2026-03-05"}, False),
    ],
)
def test_corrections_filters(client: TestClient, admin: User, history: dict, params: dict, found: bool) -> None:
    assert ids(client.get(CORRECTIONS, params=params)) == ([str(history["camry_fix"].id)] if found else [])


# --- audit log ------------------------------------------------------------------------------------------------------


@pytest.fixture
def events(db: Session, admin: User) -> dict:
    other = add_user(db, "omar.haddad@sijil.demo", full_name="Omar Haddad", role=UserRole.PLATFORM_ADMIN)
    org_id = uuid.uuid4()
    return {
        "approved": add_event(db, admin, "organization.approved", "organization", org_id,
                              {"changes": {"status": ["pending", "approved"]}}, at(4, 1)),
        "updated": add_event(db, other, "user.updated", "user", admin.id,
                             {"changes": {"full_name": ["Mariam", "Mariam Al Hashimi"]}}, at(4, 5)),
        # 21:00 UTC on 10 Apr is already 11 Apr in the UAE.
        "issued": add_event(db, admin, "api_key.issued", "api_key", uuid.uuid4(),
                            {"partner_name": "Gulf Shield Insurance", "key_prefix": "1a2b3c4d"}, at(4, 10, 21)),
        "org_id": org_id,
        "other": other,
    }


def test_audit_log_newest_first(client: TestClient, events: dict) -> None:
    response = client.get(AUDIT)
    assert ids(response) == [str(events[name].id) for name in ("issued", "updated", "approved")]
    first = response.json()["items"][0]
    assert first["action"] == "api_key.issued"
    assert first["actor_label"] == "admin@sijil.demo"
    assert first["details"] == {"partner_name": "Gulf Shield Insurance", "key_prefix": "1a2b3c4d"}


def test_audit_log_filters(client: TestClient, events: dict, admin: User) -> None:
    def found(**params) -> list[str]:
        return ids(client.get(AUDIT, params=params))

    assert found(action="user.updated") == [str(events["updated"].id)]
    assert found(target_type="organization") == [str(events["approved"].id)]
    assert found(target_type="organization", target_id=str(events["org_id"])) == [str(events["approved"].id)]
    assert found(actor="OMAR") == [str(events["updated"].id)]
    assert found(actor_id=str(admin.id)) == [str(events["issued"].id), str(events["approved"].id)]
    assert found(q="gulf shield") == [str(events["issued"].id)]  # text inside the details
    assert found(q="approved") == [str(events["approved"].id)]
    assert found(q="100%") == []  # LIKE wildcards match literally
    assert found(date_from="2026-04-11") == [str(events["issued"].id)]
    assert found(date_to="2026-04-10") == [str(events["updated"].id), str(events["approved"].id)]
    assert found(date_from="2026-04-05", date_to="2026-04-05") == [str(events["updated"].id)]
    assert found(action="  ") == [str(events[name].id) for name in ("issued", "updated", "approved")]


def test_audit_log_pages(client: TestClient, events: dict) -> None:
    seen = []
    for page in (1, 2, 3):
        response = client.get(AUDIT, params={"page": page, "page_size": 1})
        assert response.json()["total"] == 3
        seen += ids(response)
    assert seen == [str(events[name].id) for name in ("issued", "updated", "approved")]


def test_audit_options_list_the_actions_and_target_types(client: TestClient, events: dict) -> None:
    response = client.get(AUDIT_OPTIONS)
    assert response.status_code == 200
    assert response.json() == {
        "actions": ["api_key.issued", "organization.approved", "user.updated"],
        "target_types": ["api_key", "organization", "user"],
    }


def test_audit_details_never_show_credentials(client: TestClient, db: Session, admin: User) -> None:
    add_event(db, admin, "user.updated", "user", admin.id, {
        "changes": {"password_hash": ["$argon2id$old", "$argon2id$new"], "email": ["a@sijil.demo", "b@sijil.demo"]},
        "temporary_password": new_password(),
        "sessions": [{"token_hash": "abc", "id": 1}],
        "api_key": f"sjl_1a2b3c4d_{new_password()}",
        "Secret": "x",
        "key_prefix": "1a2b3c4d",
        "was_temporary": True,
    }, at(5, 1))
    details = client.get(AUDIT).json()["items"][0]["details"]
    assert details == {
        "changes": {"password_hash": "[redacted]", "email": ["a@sijil.demo", "b@sijil.demo"]},
        "temporary_password": "[redacted]",
        "sessions": [{"token_hash": "[redacted]", "id": 1}],
        "api_key": "[redacted]",
        "Secret": "[redacted]",
        "key_prefix": "1a2b3c4d",
        "was_temporary": True,
    }


def test_real_admin_actions_appear_in_the_log_without_secrets(client: TestClient, db: Session, admin: User) -> None:
    """End to end: a password reset is audited, and the log shows it without the temporary password."""
    target = add_user(db, "joseph.santos@sijil.demo", full_name="Joseph Santos")
    reset = client.post(f"/api/v1/admin/users/{target.id}/reset-password", headers=csrf(client))
    assert reset.status_code == 200
    temporary = reset.json()["temporary_password"]

    response = client.get(AUDIT, params={"action": "user.password_reset"})
    assert response.status_code == 200
    [item] = response.json()["items"]
    assert item["target_id"] == str(target.id)
    assert temporary not in response.text
    assert "password_hash" not in response.text
    assert client.get(AUDIT, params={"q": temporary}).json()["total"] == 0


# --- validation -----------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("path", [FLAGS, CORRECTIONS, AUDIT])
@pytest.mark.parametrize(
    "params",
    [
        {"page": 0},
        {"page": 100_001},
        {"page": 10**30},
        {"page": "abc"},
        {"page_size": 0},
        {"page_size": 101},
        {"page_size": 10**30},
        {"date_from": "11/04/2026"},
    ],
)
def test_bad_paging_and_dates_are_422(client: TestClient, admin: User, path: str, params: dict) -> None:
    response = client.get(path, params=params)
    assert response.status_code == 422, response.text
    assert response.json()["error"]["code"] == "validation_error"


@pytest.mark.parametrize("path", [FLAGS, CORRECTIONS, AUDIT])
def test_reversed_date_range_is_422(client: TestClient, admin: User, path: str) -> None:
    response = client.get(path, params={"date_from": "2026-04-12", "date_to": "2026-04-11"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_date_range"


@pytest.mark.parametrize(
    ("path", "params", "code"),
    [
        (FLAGS, {"vin": "OOO"}, "invalid_vin_query"),
        (CORRECTIONS, {"vin": "x" * 41}, "validation_error"),
        (FLAGS, {"emirate": "Texas"}, "validation_error"),
        (FLAGS, {"flag_type": "odd"}, "validation_error"),
        (FLAGS, {"record_type": "odd"}, "validation_error"),
        (FLAGS, {"organization_id": "not-a-uuid"}, "validation_error"),
        (FLAGS, {"organization": "a\x00b"}, "validation_error"),
        (CORRECTIONS, {"reason": "mood"}, "validation_error"),
        (AUDIT, {"actor_id": "nope"}, "validation_error"),
        (AUDIT, {"action": "a" * 65}, "validation_error"),
        (AUDIT, {"q": "x" * 201}, "validation_error"),
        (AUDIT, {"q": "a\x00b"}, "validation_error"),
    ],
)
def test_bad_filters_are_422(client: TestClient, admin: User, path: str, params: dict, code: str) -> None:
    response = client.get(path, params=params)
    assert response.status_code == 422, response.text
    assert response.json()["error"]["code"] == code


# --- read-only -------------------------------------------------------------------------------------------------------


def test_review_is_read_only(client: TestClient, db: Session, admin: User, history: dict, events: dict) -> None:
    def counts() -> tuple[int, int]:
        return (db.scalar(select(func.count()).select_from(ServiceRecord)),
                db.scalar(select(func.count()).select_from(AuditEvent)))

    before = counts()
    event_id = events["approved"].id
    record_id = history["patrol_drop"].id
    for path in (*ALL_READS, f"{AUDIT}/{event_id}", f"{FLAGS}/{record_id}"):
        for method in ("post", "put", "patch", "delete"):
            response = client.request(method, path, json={}, headers=csrf(client))
            assert response.status_code in (404, 405), (method, path, response.status_code)
    for path in ALL_READS:  # browsing is not itself an audited action, so the log does not grow by being read
        assert client.get(path).status_code == 200
    assert counts() == before
    db.expire_all()
    assert db.get(ServiceRecord, record_id).is_mileage_flagged is True
    assert db.get(AuditEvent, event_id).action == "organization.approved"
