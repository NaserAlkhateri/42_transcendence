"""Platform-admin review (HA-05): the mileage-flagged records queue, the corrections (dispute) trail and the
audit log browser. Read-only by design: there is no route here that changes a record or an audit event."""

import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.v1.record_search import _check_range, _text
from app.auth.permissions import PlatformAdmin
from app.core.errors import ApiError
from app.db.session import get_db
from app.models import CorrectionReason
from app.schemas.admin_review import (
    AuditEventOut,
    AuditEventPage,
    AuditOptions,
    CorrectionItem,
    CorrectionPage,
    FlagCorrection,
    FlaggedRecord,
    FlaggedRecordPage,
    RecordVersion,
)
from app.schemas.organizations import Emirate
from app.services import admin_review
from app.services.admin_review import AuditFilters, CorrectionFilters, FlagFilters, FlagType, RecordType, SortOrder
from app.services.vin import InvalidVinError, normalize_vin_fragment

router = APIRouter(prefix="/admin", tags=["admin: review"])

DbSession = Annotated[Session, Depends(get_db)]
Page = Annotated[int, Query(ge=1, le=100_000)]  # bounded so OFFSET can never overflow
PageSize = Annotated[int, Query(ge=1, le=100)]
VinQuery = Annotated[
    str | None,
    Query(max_length=40, description="Part of a VIN; case, spaces, dashes and Arabic-Indic digits are normalized"),
]
OrganizationName = Annotated[str | None, Query(max_length=200, description="Organization name (substring)")]
DateFrom = Annotated[date | None, Query(description="YYYY-MM-DD, inclusive")]
DateTo = Annotated[date | None, Query(description="YYYY-MM-DD, inclusive")]


def _vin(vin: str | None) -> str | None:
    try:
        return normalize_vin_fragment(vin) or None if vin else None
    except InvalidVinError as exc:
        raise ApiError(422, "invalid_vin_query", str(exc)) from exc


def _dates(date_from: date | None, date_to: date | None) -> None:
    _check_range(date_from, date_to, "invalid_date_range", "Date: 'from' must not be later than 'to'.")


@router.get("/review/flagged-records", response_model=FlaggedRecordPage)
def list_flagged_records(
    _: PlatformAdmin,
    db: DbSession,
    vin: VinQuery = None,
    organization_id: uuid.UUID | None = None,
    organization: OrganizationName = None,
    emirate: Emirate | None = None,
    date_from: Annotated[date | None, Query(description="Service date (YYYY-MM-DD), inclusive")] = None,
    date_to: Annotated[date | None, Query(description="Service date (YYYY-MM-DD), inclusive")] = None,
    flag_type: Annotated[
        FlagType | None,
        Query(description="rollback: lower than an earlier reading; backdated: higher than a later one"),
    ] = None,
    record_type: Annotated[RecordType, Query(description="original or correction")] = "all",
    corrected: Annotated[bool | None, Query(description="Whether a later correction replaces the record")] = None,
    order: Annotated[SortOrder, Query(description="By when the record was added")] = "desc",
    page: Page = 1,
    page_size: PageSize = 20,
) -> FlaggedRecordPage:
    """Mileage-flagged service records across every organization, newest first, with today's neighbouring readings
    and the correction that replaced the record, if any."""
    _dates(date_from, date_to)
    filters = FlagFilters(
        vin=_vin(vin), organization_id=organization_id, organization=_text(organization), emirate=emirate,
        date_from=date_from, date_to=date_to, flag_type=flag_type, record_type=record_type, corrected=corrected,
        order=order,
    )
    rows, total = admin_review.flagged_records(db, filters, page=page, page_size=page_size)
    items = [
        FlaggedRecord(
            id=row.id, vin=row.vin, make=row.make, model=row.model, model_year=row.model_year,
            service_date=row.service_date, created_at=row.created_at, category=row.category,
            work_codes=row.work_codes, odometer_km=row.odometer_km, organization_id=row.organization_id,
            organization_name=row.organization_name, emirate=row.emirate, staff_name=row.staff_name, notes=row.notes,
            corrects_record_id=row.corrects_record_id, correction_reason=row.correction_reason,
            earlier_max_km=row.earlier_max_km, later_min_km=row.later_min_km,
            flag_reasons=admin_review.flag_reasons(row.odometer_km, row.earlier_max_km, row.later_min_km),
            corrected_by=FlagCorrection(
                id=row.corrected_by_id, service_date=row.corrected_by_service_date,
                odometer_km=row.corrected_by_odometer_km, correction_reason=row.corrected_by_reason,
                is_mileage_flagged=row.corrected_by_flagged, created_at=row.corrected_by_created_at,
            ) if row.corrected_by_id else None,
        )
        for row in rows
    ]
    return FlaggedRecordPage(items=items, total=total, page=page, page_size=page_size)


@router.get("/review/corrections", response_model=CorrectionPage)
def list_corrections(
    _: PlatformAdmin,
    db: DbSession,
    vin: VinQuery = None,
    organization_id: uuid.UUID | None = None,
    organization: OrganizationName = None,
    emirate: Emirate | None = None,
    date_from: Annotated[date | None, Query(description="Day the correction was added (UAE), inclusive")] = None,
    date_to: Annotated[date | None, Query(description="Day the correction was added (UAE), inclusive")] = None,
    reason: CorrectionReason | None = None,
    original_flagged: Annotated[bool | None, Query(description="The original reading was mileage-flagged")] = None,
    order: SortOrder = "desc",
    page: Page = 1,
    page_size: PageSize = 20,
) -> CorrectionPage:
    """Every correction with the original it replaced. Sijil has no separate dispute object: an organization that
    disputes its own record corrects it (AG-04), so this list is the dispute trail."""
    _dates(date_from, date_to)
    filters = CorrectionFilters(
        vin=_vin(vin), organization_id=organization_id, organization=_text(organization), emirate=emirate,
        date_from=date_from, date_to=date_to, reason=reason, original_flagged=original_flagged, order=order,
    )
    rows, total = admin_review.corrections(db, filters, page=page, page_size=page_size)
    items = [
        CorrectionItem(
            id=row.id, vin=row.vin, make=row.make, model=row.model, model_year=row.model_year,
            organization_id=row.organization_id, organization_name=row.organization_name, emirate=row.emirate,
            correction_reason=row.correction_reason, created_at=row.created_at, corrected_by_id=row.corrected_by_id,
            original=RecordVersion(
                id=row.original_id, service_date=row.original_service_date, category=row.original_category,
                work_codes=row.original_work_codes, odometer_km=row.original_odometer_km,
                is_mileage_flagged=row.original_is_mileage_flagged, created_at=row.original_created_at,
                staff_name=row.original_staff_name,
            ),
            correction=RecordVersion(
                id=row.id, service_date=row.service_date, category=row.category, work_codes=row.work_codes,
                odometer_km=row.odometer_km, is_mileage_flagged=row.is_mileage_flagged, created_at=row.created_at,
                staff_name=row.staff_name,
            ),
        )
        for row in rows
    ]
    return CorrectionPage(items=items, total=total, page=page, page_size=page_size)


@router.get("/audit-events", response_model=AuditEventPage)
def list_audit_events(
    _: PlatformAdmin,
    db: DbSession,
    actor: Annotated[str | None, Query(max_length=320, description="Actor email (substring)")] = None,
    actor_id: uuid.UUID | None = None,
    action: Annotated[str | None, Query(max_length=64, description="Exact action, e.g. user.updated")] = None,
    target_type: Annotated[str | None, Query(max_length=64, description="Exact target type, e.g. organization")] = None,
    target_id: Annotated[str | None, Query(max_length=64)] = None,
    date_from: Annotated[date | None, Query(description="Day of the event (UAE), inclusive")] = None,
    date_to: Annotated[date | None, Query(description="Day of the event (UAE), inclusive")] = None,
    q: Annotated[str | None, Query(max_length=200, description="Text in the action, actor, target or details")] = None,
    page: Page = 1,
    page_size: PageSize = 20,
) -> AuditEventPage:
    """The platform audit log, newest first. Credential-like keys in `details` are redacted."""
    _dates(date_from, date_to)
    filters = AuditFilters(
        actor=_text(actor), actor_id=actor_id, action=_text(action), target_type=_text(target_type),
        target_id=_text(target_id), date_from=date_from, date_to=date_to, q=_text(q),
    )
    events, total = admin_review.audit_events(db, filters, page=page, page_size=page_size)
    items = [
        AuditEventOut(
            id=event.id, created_at=event.created_at, actor_id=event.actor_id, actor_label=event.actor_label,
            action=event.action, target_type=event.target_type, target_id=event.target_id,
            details=admin_review.redact(event.details or {}),
        )
        for event in events
    ]
    return AuditEventPage(items=items, total=total, page=page, page_size=page_size)


@router.get("/audit-events/options", response_model=AuditOptions)
def audit_event_options(_: PlatformAdmin, db: DbSession) -> AuditOptions:
    """The actions and target types present in the log, for the filter menus."""
    actions, target_types = admin_review.audit_options(db)
    return AuditOptions(actions=actions, target_types=target_types)
