"""Entity dashboard (HA-06): an organisation's own submissions and, for its entity admins, activity per staff member.

Read-only. Scoped to one organisation: active entity admins and staff of that organisation (and platform admins)
see the summary; the per-staff breakdown is for entity admins and platform admins. The records list itself is the
AG-06 search (`GET /organizations/{id}/records/search`), which takes `staff_id` to show one person's submissions."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.v1.records import SUBMITTER_ROLES
from app.auth.dependencies import CurrentUser
from app.auth.permissions import require_org_role
from app.db.session import get_db
from app.models import MemberRole
from app.schemas.entity_dashboard import DashboardOrganization, EntityDashboard, StaffActivityList
from app.services.entity_dashboard import organization_totals, staff_activity, staff_totals
from app.services.organizations import get_organization

router = APIRouter(prefix="/organizations/{organization_id}", tags=["entity dashboard"])

DbSession = Annotated[Session, Depends(get_db)]
REVIEWERS = {MemberRole.ENTITY_ADMIN}


@router.get("/dashboard", response_model=EntityDashboard)
def organization_dashboard(organization_id: uuid.UUID, user: CurrentUser, db: DbSession) -> EntityDashboard:
    """The organisation (with its emirate and status), its submission totals and the viewer's own submissions."""
    organization = get_organization(db, organization_id)
    membership = require_org_role(db, user, organization_id, SUBMITTER_ROLES)
    return EntityDashboard(
        organization=DashboardOrganization.model_validate(organization),
        viewer_role=membership.role.value if membership else "platform_admin",
        totals=organization_totals(db, organization_id),
        mine=staff_totals(db, organization_id, user.id) if membership else None,
    )


@router.get("/staff-activity", response_model=StaffActivityList)
def organization_staff_activity(organization_id: uuid.UUID, user: CurrentUser, db: DbSession) -> StaffActivityList:
    """Submissions per staff member (records, corrections, mileage flags, last activity), including members who
    have not submitted yet and deleted accounts (by their name snapshot). Entity admins and platform admins only."""
    get_organization(db, organization_id)
    require_org_role(db, user, organization_id, REVIEWERS)
    return StaffActivityList(items=staff_activity(db, organization_id))
