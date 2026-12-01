"""Entity dashboard (HA-06): an organisation's submissions at a glance and, for its admins, per-staff activity."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from app.models import MemberRole, MemberStatus, OrganizationKind, OrganizationStatus


class DashboardOrganization(BaseModel):
    model_config = {"from_attributes": True}

    id: uuid.UUID
    name: str
    kind: OrganizationKind
    emirate: str | None
    status: OrganizationStatus


class SubmissionCounts(BaseModel):
    """`records` counts every row (originals and corrections); `originals` + `corrections` == `records`."""

    records: int
    originals: int
    corrections: int
    mileage_flags: int
    last_submitted_at: datetime | None  # newest created_at; None when nothing was submitted yet


class OrganizationTotals(SubmissionCounts):
    vehicles: int  # distinct vehicles the organisation has serviced
    submitted_last_30_days: int  # rows created in the last 30 days
    active_members: int


class EntityDashboard(BaseModel):
    organization: DashboardOrganization
    viewer_role: Literal["entity_admin", "entity_staff", "platform_admin"]
    totals: OrganizationTotals
    mine: SubmissionCounts | None  # the viewer's own submissions; None for platform admins


class StaffActivity(SubmissionCounts):
    """One person who submitted for the organisation, or a member who has not submitted yet.
    `staff_id` is None once the account is deleted; the name then comes from the records' snapshot."""

    staff_id: uuid.UUID | None
    full_name: str
    role: MemberRole | None  # None: no longer a member of this organisation
    member_status: MemberStatus | None


class StaffActivityList(BaseModel):
    items: list[StaffActivity]
