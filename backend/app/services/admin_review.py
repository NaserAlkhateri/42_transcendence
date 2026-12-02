"""Platform-admin review (HA-05): the mileage-flagged records queue, the corrections trail and the audit log.

Everything here only reads. Service records are append-only (a database trigger) and audit events are only ever
added by `record_audit`, so the review screens can look at history but never change it.

Sijil has no separate "dispute" object: a workshop or dealership that disagrees with a record it added appends a
correction (AG-04). The corrections list is therefore the dispute trail, showing each original next to the
correction that replaced it."""

import re
import uuid
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from typing import Any, Literal

from sqlalchemy import ColumnElement, Row, String, cast, exists, func, or_, select
from sqlalchemy.orm import Session, aliased

from app.core.time import UAE_TIME
from app.models import AuditEvent, CorrectionReason, Organization, ServiceRecord, Vehicle

FlagType = Literal["rollback", "backdated"]
SortOrder = Literal["asc", "desc"]
RecordType = Literal["all", "original", "correction"]


# --- shared helpers -------------------------------------------------------------------------------------------


def uae_day_bounds(date_from: date | None, date_to: date | None) -> tuple[datetime | None, datetime | None]:
    """Inclusive calendar days in UAE time as a half-open timestamp range, so an index on created_at still works."""
    start = datetime.combine(date_from, time.min, UAE_TIME) if date_from else None
    end = datetime.combine(date_to + timedelta(days=1), time.min, UAE_TIME) if date_to else None
    return start, end


def _created_between(column, date_from: date | None, date_to: date | None) -> list[ColumnElement[bool]]:
    start, end = uae_day_bounds(date_from, date_to)
    conditions: list[ColumnElement[bool]] = []
    if start is not None:
        conditions.append(column >= start)
    if end is not None:
        conditions.append(column < end)
    return conditions


# --- mileage-flagged records ----------------------------------------------------------------------------------


@dataclass(frozen=True)
class FlagFilters:
    """All optional and AND-combined. Text is already stripped (None when blank), `vin` an upper-case fragment."""

    vin: str | None = None
    organization_id: uuid.UUID | None = None
    organization: str | None = None  # organization-name snapshot, substring
    emirate: str | None = None  # of the organization today; records of a deleted organization have none
    date_from: date | None = None  # service date, inclusive
    date_to: date | None = None
    flag_type: FlagType | None = None
    record_type: RecordType = "all"
    corrected: bool | None = None  # a later correction replaces the record
    order: SortOrder = "desc"  # by when the record was added


_record = ServiceRecord
_correction = aliased(ServiceRecord, name="correction")  # the record that corrects this one, if any
_other = aliased(ServiceRecord, name="other")  # another record of the same vehicle
_other_fix = aliased(ServiceRecord, name="other_fix")


def _effective_neighbours() -> list[ColumnElement[bool]]:
    """Other records of the same vehicle that count in today's effective history: not replaced by a correction,
    and not the correction of this record (which replaces it). The same rule `services.records` flags with."""
    return [
        _other.vehicle_id == _record.vehicle_id,
        _other.id != _record.id,
        or_(_other.corrects_record_id.is_(None), _other.corrects_record_id != _record.id),
        ~exists().where(_other_fix.corrects_record_id == _other.id),
    ]


# Highest reading dated on or before the record, and lowest reading dated after it, in today's history.
EARLIER_MAX_KM = (
    select(func.max(_other.odometer_km))
    .where(*_effective_neighbours(), _other.service_date <= _record.service_date)
    .correlate(_record)
    .scalar_subquery()
)
LATER_MIN_KM = (
    select(func.min(_other.odometer_km))
    .where(*_effective_neighbours(), _other.service_date > _record.service_date)
    .correlate(_record)
    .scalar_subquery()
)

FLAG_COLUMNS = (
    _record.id,
    Vehicle.vin,
    Vehicle.make,
    Vehicle.model,
    Vehicle.model_year,
    _record.service_date,
    _record.created_at,
    _record.category,
    _record.work_codes,
    _record.odometer_km,
    _record.organization_id,
    _record.organization_name,
    Organization.emirate,
    _record.staff_name,
    _record.notes,
    _record.is_mileage_flagged,
    _record.corrects_record_id,
    _record.correction_reason,
    EARLIER_MAX_KM.label("earlier_max_km"),
    LATER_MIN_KM.label("later_min_km"),
    _correction.id.label("corrected_by_id"),
    _correction.service_date.label("corrected_by_service_date"),
    _correction.odometer_km.label("corrected_by_odometer_km"),
    _correction.correction_reason.label("corrected_by_reason"),
    _correction.is_mileage_flagged.label("corrected_by_flagged"),
    _correction.created_at.label("corrected_by_created_at"),
)


def _flag_conditions(filters: FlagFilters) -> list[ColumnElement[bool]]:
    conditions: list[ColumnElement[bool]] = [_record.is_mileage_flagged.is_(True)]
    if filters.vin:
        conditions.append(Vehicle.vin.contains(filters.vin, autoescape=True))
    if filters.organization_id is not None:
        conditions.append(_record.organization_id == filters.organization_id)
    if filters.organization:
        conditions.append(_record.organization_name.icontains(filters.organization, autoescape=True))
    if filters.emirate:
        conditions.append(Organization.emirate == filters.emirate)
    if filters.date_from is not None:
        conditions.append(_record.service_date >= filters.date_from)
    if filters.date_to is not None:
        conditions.append(_record.service_date <= filters.date_to)
    if filters.flag_type == "rollback":
        conditions.append(EARLIER_MAX_KM > _record.odometer_km)
    elif filters.flag_type == "backdated":
        conditions.append(LATER_MIN_KM < _record.odometer_km)
    if filters.record_type == "original":
        conditions.append(_record.corrects_record_id.is_(None))
    elif filters.record_type == "correction":
        conditions.append(_record.corrects_record_id.is_not(None))
    if filters.corrected is not None:
        conditions.append(_correction.id.is_not(None) if filters.corrected else _correction.id.is_(None))
    return conditions


def _flag_query(columns, filters: FlagFilters):
    return (
        select(*columns)
        .select_from(_record)
        .join(Vehicle, Vehicle.id == _record.vehicle_id)
        .outerjoin(Organization, Organization.id == _record.organization_id)
        .outerjoin(_correction, _correction.corrects_record_id == _record.id)  # unique: never duplicates rows
        .where(*_flag_conditions(filters))
    )


def flagged_records(db: Session, filters: FlagFilters, *, page: int, page_size: int) -> tuple[list[Row], int]:
    """One page of mileage-flagged records (newest added first by default) and the number of all matches."""
    total = db.scalar(_flag_query([func.count()], filters)) or 0
    newest = filters.order == "desc"
    query = (
        _flag_query(FLAG_COLUMNS, filters)
        .order_by(_record.created_at.desc() if newest else _record.created_at.asc(), _record.id.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    return list(db.execute(query).all()), total


def flag_reasons(odometer_km: int, earlier_max_km: int | None, later_min_km: int | None) -> list[FlagType]:
    """Why the reading still does not fit today's history. Empty when later records or corrections made it fit."""
    reasons: list[FlagType] = []
    if earlier_max_km is not None and odometer_km < earlier_max_km:
        reasons.append("rollback")
    if later_min_km is not None and odometer_km > later_min_km:
        reasons.append("backdated")
    return reasons


# --- corrections (the dispute trail) --------------------------------------------------------------------------


@dataclass(frozen=True)
class CorrectionFilters:
    vin: str | None = None
    organization_id: uuid.UUID | None = None
    organization: str | None = None
    emirate: str | None = None
    date_from: date | None = None  # when the correction was added (UAE date), inclusive
    date_to: date | None = None
    reason: CorrectionReason | None = None
    original_flagged: bool | None = None  # the original reading was mileage-flagged
    order: SortOrder = "desc"


_fix = ServiceRecord
_original = aliased(ServiceRecord, name="original")
_superseded_by = aliased(ServiceRecord, name="superseded_by")

CORRECTION_COLUMNS = (
    _fix.id,
    Vehicle.vin,
    Vehicle.make,
    Vehicle.model,
    Vehicle.model_year,
    _fix.created_at,
    _fix.organization_id,
    _fix.organization_name,
    Organization.emirate,
    _fix.staff_name,
    _fix.correction_reason,
    _fix.service_date,
    _fix.category,
    _fix.work_codes,
    _fix.odometer_km,
    _fix.is_mileage_flagged,
    _superseded_by.id.label("corrected_by_id"),
    _original.id.label("original_id"),
    _original.service_date.label("original_service_date"),
    _original.created_at.label("original_created_at"),
    _original.category.label("original_category"),
    _original.work_codes.label("original_work_codes"),
    _original.odometer_km.label("original_odometer_km"),
    _original.is_mileage_flagged.label("original_is_mileage_flagged"),
    _original.staff_name.label("original_staff_name"),
)


def _correction_query(columns, filters: CorrectionFilters):
    conditions: list[ColumnElement[bool]] = []
    if filters.vin:
        conditions.append(Vehicle.vin.contains(filters.vin, autoescape=True))
    if filters.organization_id is not None:
        conditions.append(_fix.organization_id == filters.organization_id)
    if filters.organization:
        conditions.append(_fix.organization_name.icontains(filters.organization, autoescape=True))
    if filters.emirate:
        conditions.append(Organization.emirate == filters.emirate)
    conditions += _created_between(_fix.created_at, filters.date_from, filters.date_to)
    if filters.reason is not None:
        conditions.append(_fix.correction_reason == filters.reason)
    if filters.original_flagged is not None:
        conditions.append(_original.is_mileage_flagged.is_(filters.original_flagged))
    return (
        select(*columns)
        .select_from(_fix)
        .join(_original, _original.id == _fix.corrects_record_id)
        .join(Vehicle, Vehicle.id == _fix.vehicle_id)
        .outerjoin(Organization, Organization.id == _fix.organization_id)
        .outerjoin(_superseded_by, _superseded_by.corrects_record_id == _fix.id)
        .where(*conditions)
    )


def corrections(db: Session, filters: CorrectionFilters, *, page: int, page_size: int) -> tuple[list[Row], int]:
    total = db.scalar(_correction_query([func.count()], filters)) or 0
    newest = filters.order == "desc"
    query = (
        _correction_query(CORRECTION_COLUMNS, filters)
        .order_by(_fix.created_at.desc() if newest else _fix.created_at.asc(), _fix.id.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    return list(db.execute(query).all()), total


# --- audit log ------------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class AuditFilters:
    actor: str | None = None  # substring of the actor's email snapshot
    actor_id: uuid.UUID | None = None
    action: str | None = None  # exact, e.g. "user.updated"
    target_type: str | None = None  # exact, e.g. "organization"
    target_id: str | None = None  # exact
    date_from: date | None = None  # UAE date, inclusive
    date_to: date | None = None
    q: str | None = None  # substring of the action, target, actor or details


def _audit_conditions(filters: AuditFilters) -> list[ColumnElement[bool]]:
    conditions: list[ColumnElement[bool]] = []
    if filters.actor:
        conditions.append(AuditEvent.actor_label.icontains(filters.actor, autoescape=True))
    if filters.actor_id is not None:
        conditions.append(AuditEvent.actor_id == filters.actor_id)
    if filters.action:
        conditions.append(AuditEvent.action == filters.action)
    if filters.target_type:
        conditions.append(AuditEvent.target_type == filters.target_type)
    if filters.target_id:
        conditions.append(AuditEvent.target_id == filters.target_id)
    conditions += _created_between(AuditEvent.created_at, filters.date_from, filters.date_to)
    if filters.q:
        conditions.append(or_(
            AuditEvent.action.icontains(filters.q, autoescape=True),
            AuditEvent.actor_label.icontains(filters.q, autoescape=True),
            AuditEvent.target_type.icontains(filters.q, autoescape=True),
            AuditEvent.target_id.icontains(filters.q, autoescape=True),
            cast(AuditEvent.details, String).icontains(filters.q, autoescape=True),
        ))
    return conditions


def audit_events(db: Session, filters: AuditFilters, *, page: int, page_size: int) -> tuple[list[AuditEvent], int]:
    """Newest first; ties broken by id so pages never repeat or skip an event."""
    conditions = _audit_conditions(filters)
    total = db.scalar(select(func.count()).select_from(AuditEvent).where(*conditions)) or 0
    events = db.scalars(
        select(AuditEvent)
        .where(*conditions)
        .order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return list(events), total


def audit_options(db: Session) -> tuple[list[str], list[str]]:
    """The actions and target types that occur in the log, for the filter menus."""
    actions = db.scalars(select(AuditEvent.action).distinct().order_by(AuditEvent.action)).all()
    target_types = db.scalars(select(AuditEvent.target_type).distinct().order_by(AuditEvent.target_type)).all()
    return list(actions), list(target_types)


REDACTED = "[redacted]"
# Keys that could hold a credential. Nothing writes one today (temporary passwords, session tokens and API key
# secrets are deliberately left out of `record_audit` calls); this keeps a future mistake off the admin screen.
_SECRET_KEY = re.compile(r"password|passwd|secret|token|hash|api_key|apikey|csrf|cookie|credential", re.IGNORECASE)


def redact(value: Any) -> Any:
    """A copy of audit details with the value of every credential-like key replaced by "[redacted]"."""
    if isinstance(value, dict):
        return {key: REDACTED if _SECRET_KEY.search(str(key)) else redact(item) for key, item in value.items()}
    if isinstance(value, list):
        return [redact(item) for item in value]
    return value
