"""Responses of the platform-admin review screens (HA-05). Read-only views of history; no request bodies."""

import uuid
from datetime import date, datetime
from typing import Any

from pydantic import BaseModel

from app.models import CorrectionReason, RecordCategory
from app.services.admin_review import FlagType


class FlagCorrection(BaseModel):
    """The correction that replaced a flagged record."""

    id: uuid.UUID
    service_date: date
    odometer_km: int
    correction_reason: CorrectionReason
    is_mileage_flagged: bool
    created_at: datetime


class FlaggedRecord(BaseModel):
    id: uuid.UUID
    vin: str
    make: str | None
    model: str | None
    model_year: int | None
    service_date: date
    created_at: datetime
    category: RecordCategory
    work_codes: list[str]
    odometer_km: int
    organization_id: uuid.UUID | None  # None once the organization is deleted; organization_name keeps the name
    organization_name: str
    emirate: str | None  # the organization's emirate; None for a deleted organization
    staff_name: str
    notes: str | None
    corrects_record_id: uuid.UUID | None  # this record is itself a correction
    correction_reason: CorrectionReason | None
    # Context from today's effective history (corrected records left out), for the reviewer:
    earlier_max_km: int | None  # highest reading dated on or before this one
    later_min_km: int | None  # lowest reading dated after this one
    flag_reasons: list[FlagType]  # empty when the reading fits today's history
    corrected_by: FlagCorrection | None


class FlaggedRecordPage(BaseModel):
    items: list[FlaggedRecord]
    total: int
    page: int
    page_size: int


class RecordVersion(BaseModel):
    """One side of a correction: the values as recorded."""

    id: uuid.UUID
    service_date: date
    category: RecordCategory
    work_codes: list[str]
    odometer_km: int
    is_mileage_flagged: bool
    created_at: datetime
    staff_name: str


class CorrectionItem(BaseModel):
    """A correction (the dispute trail): the original record next to the record that replaced it."""

    id: uuid.UUID  # the correction
    vin: str
    make: str | None
    model: str | None
    model_year: int | None
    organization_id: uuid.UUID | None
    organization_name: str
    emirate: str | None
    correction_reason: CorrectionReason
    created_at: datetime
    corrected_by_id: uuid.UUID | None  # a later correction replaced this one too (a chain)
    original: RecordVersion
    correction: RecordVersion


class CorrectionPage(BaseModel):
    items: list[CorrectionItem]
    total: int
    page: int
    page_size: int


class AuditEventOut(BaseModel):
    id: uuid.UUID
    created_at: datetime
    actor_id: uuid.UUID | None  # None once the actor's account is deleted
    actor_label: str  # the actor's email when the event happened
    action: str
    target_type: str
    target_id: str
    details: dict[str, Any]  # credential-like keys are redacted


class AuditEventPage(BaseModel):
    items: list[AuditEventOut]
    total: int
    page: int
    page_size: int


class AuditOptions(BaseModel):
    actions: list[str]
    target_types: list[str]
