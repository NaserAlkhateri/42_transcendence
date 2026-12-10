"""Organization system (NA-03), member side: register a business, view it, keep its details up to date
and resubmit after a rejection. Platform-admin review and CRUD live in admin_organizations.py."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.dependencies import CurrentUser
from app.auth.permissions import require_org_role
from app.auth.throttle import check_registration_allowed
from app.core.errors import ApiError
from app.db.session import get_db
from app.models import MemberRole, Organization, OrganizationMember, OrganizationStatus, User, UserRole
from app.schemas.organizations import OrganizationOut, OrganizationRegistration, OrganizationUpdate
from app.services.audit import record_audit
from app.services.notifications import organization_notices, publish_notices
from app.services.organizations import apply_changes, get_organization, licence_taken_error

router = APIRouter(prefix="/organizations", tags=["organizations"])

DbSession = Annotated[Session, Depends(get_db)]
ANY_MEMBER = {MemberRole.ENTITY_ADMIN, MemberRole.ENTITY_STAFF}


@router.post("", response_model=OrganizationOut, status_code=status.HTTP_201_CREATED)
def register_organization(body: OrganizationRegistration, user: CurrentUser, db: DbSession) -> Organization:
    """Apply as a workshop or dealership. The applicant becomes its entity admin; it stays pending (and cannot
    add records) until a platform admin approves it."""
    if user.role == UserRole.PLATFORM_ADMIN:
        raise ApiError(403, "forbidden", "Platform admins create organizations from the admin page.")
    check_registration_allowed(user.id)
    # Lock the applicant's row so two simultaneous submissions can't both pass the "one pending" check.
    db.execute(select(User.id).where(User.id == user.id).with_for_update())
    already_pending = db.scalar(
        select(Organization.id)
        .join(OrganizationMember, OrganizationMember.organization_id == Organization.id)
        .where(
            OrganizationMember.user_id == user.id,
            OrganizationMember.role == MemberRole.ENTITY_ADMIN,
            Organization.status == OrganizationStatus.PENDING,
        )
        .limit(1)
    )
    if already_pending is not None:
        raise ApiError(409, "registration_pending", "You already have a registration waiting for review.")

    organization = Organization(
        name=body.name, kind=body.kind, registration_number=body.registration_number, emirate=body.emirate,
        status=OrganizationStatus.PENDING,
    )
    db.add(organization)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise licence_taken_error() from exc
    db.add(OrganizationMember(organization_id=organization.id, user_id=user.id, role=MemberRole.ENTITY_ADMIN))
    record_audit(db, user, "organization.registered", "organization", organization.id, {"name": organization.name})
    notices = organization_notices(db, organization, "organization.registered", actor_id=user.id)
    db.commit()
    publish_notices(notices)
    return organization


@router.get("/{organization_id}", response_model=OrganizationOut)
def read_organization(organization_id: uuid.UUID, user: CurrentUser, db: DbSession) -> Organization:
    """Members (any role) see their own organization, including why it was rejected."""
    organization = get_organization(db, organization_id)
    require_org_role(db, user, organization_id, ANY_MEMBER)
    return organization


@router.patch("/{organization_id}", response_model=OrganizationOut)
def update_organization(organization_id: uuid.UUID, body: OrganizationUpdate, user: CurrentUser, db: DbSession) -> Organization:
    """Entity admins keep their details current. Once approved, the name, type and licence number are fixed:
    they are what the platform admin verified and what public timelines and partners show next to each record.
    Changing them means asking a platform admin. The emirate stays editable."""
    organization = get_organization(db, organization_id)
    require_org_role(db, user, organization_id, {MemberRole.ENTITY_ADMIN}, allow_platform_admin=False)
    if (
        body.registration_number is not None
        and body.registration_number != organization.registration_number
        and organization.status == OrganizationStatus.APPROVED
    ):
        raise ApiError(409, "registration_locked", "The trade licence number of an approved organization cannot be changed.")
    if organization.status == OrganizationStatus.APPROVED and (
        (body.name is not None and body.name != organization.name)
        or (body.kind is not None and body.kind != organization.kind)
    ):
        raise ApiError(409, "identity_locked", "The name and type of an approved organization can only be changed by a platform admin.")
    changes = apply_changes(organization, body)
    if changes:
        record_audit(db, user, "organization.updated", "organization", organization.id, {"changes": changes})
        try:
            db.flush()
        except IntegrityError as exc:
            db.rollback()
            raise licence_taken_error() from exc
        notices = organization_notices(db, organization, "organization.updated", actor_id=user.id)
        db.commit()
        publish_notices(notices)
    return organization


@router.post("/{organization_id}/resubmit", response_model=OrganizationOut)
def resubmit_organization(organization_id: uuid.UUID, user: CurrentUser, db: DbSession) -> Organization:
    """After fixing what the rejection asked for, send the registration back for review."""
    organization = get_organization(db, organization_id)
    require_org_role(db, user, organization_id, {MemberRole.ENTITY_ADMIN}, allow_platform_admin=False)
    if organization.status != OrganizationStatus.REJECTED:
        raise ApiError(409, "not_rejected", "Only a rejected registration can be resubmitted.")
    organization.status = OrganizationStatus.PENDING
    organization.rejection_reason = None
    record_audit(db, user, "organization.resubmitted", "organization", organization.id, {})
    notices = organization_notices(db, organization, "organization.resubmitted", actor_id=user.id)
    db.commit()
    publish_notices(notices)
    return organization

