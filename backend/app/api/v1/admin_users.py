"""Platform-admin user management (Advanced permissions module): view, edit, delete users and manage roles."""

import secrets
import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import and_, delete, exists, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.passwords import hash_password
from app.auth.permissions import PlatformAdmin
from app.auth.sessions import revoke_all_sessions
from app.core.errors import ApiError
from app.db.session import get_db
from app.models import (
    MemberRole,
    MemberStatus,
    Organization,
    OrganizationMember,
    OrganizationStatus,
    User,
    UserRole,
    UserSession,
    UserStatus,
)
from app.schemas.auth import EffectiveRole
from app.schemas.users import (
    AdminUserCreate,
    AdminUserCreated,
    AdminUserOut,
    AdminUserUpdate,
    MembershipRoleUpdate,
    PasswordReset,
    UserPage,
)
from app.services.audit import record_audit
from app.services.notifications import account_notice, member_notice, publish_notices
from app.services.organizations import require_another_admin
from app.services.users import memberships_by_user, to_admin_user_outs

router = APIRouter(prefix="/admin/users", tags=["admin: users"])

DbSession = Annotated[Session, Depends(get_db)]


def _has_active_membership(*roles: MemberRole):
    """Active membership with one of `roles` in an approved organization (matches permissions.effective_role)."""
    return exists().where(
        OrganizationMember.user_id == User.id,
        OrganizationMember.status == MemberStatus.ACTIVE,
        OrganizationMember.role.in_(roles),
        Organization.id == OrganizationMember.organization_id,
        Organization.status == OrganizationStatus.APPROVED,
    )


def _role_filter(role: EffectiveRole):
    """SQL condition matching permissions.effective_role, so the filter agrees with what the UI shows."""
    is_consumer_account = User.role == UserRole.CONSUMER
    if role == "platform_admin":
        return User.role == UserRole.PLATFORM_ADMIN
    if role == "entity_admin":
        return and_(is_consumer_account, _has_active_membership(MemberRole.ENTITY_ADMIN))
    if role == "entity_staff":
        return and_(
            is_consumer_account,
            _has_active_membership(MemberRole.ENTITY_STAFF),
            ~_has_active_membership(MemberRole.ENTITY_ADMIN),
        )
    return and_(is_consumer_account, ~_has_active_membership(MemberRole.ENTITY_ADMIN, MemberRole.ENTITY_STAFF))


def _require_another_platform_admin(db: Session, user: User) -> None:
    """There is always at least one active platform admin. All active admin rows are locked first, so two
    admins demoting, disabling or deleting each other at the same moment are serialized and the second is
    refused. `user` is refreshed under the lock, so the decision uses its committed state."""
    active_admins = db.scalars(
        select(User.id)
        .where(User.role == UserRole.PLATFORM_ADMIN, User.status == UserStatus.ACTIVE)
        .with_for_update()
    ).all()
    db.refresh(user)
    if user.id in active_admins and len(active_admins) <= 1:
        raise ApiError(409, "last_platform_admin", "Sijil needs at least one active platform admin.")


def _get_user(db: Session, user_id: uuid.UUID) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise ApiError(404, "user_not_found", "User not found.")
    return user


@router.get("", response_model=UserPage)
def list_users(
    _: PlatformAdmin,
    db: DbSession,
    q: Annotated[str | None, Query(max_length=320, description="Matches email or name")] = None,
    role: EffectiveRole | None = None,
    user_status: Annotated[UserStatus | None, Query(alias="status")] = None,
    page: Annotated[int, Query(ge=1, le=100_000)] = 1,  # bounded so OFFSET can never overflow
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> UserPage:
    conditions = []
    if q and q.strip():
        escaped = q.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        pattern = f"%{escaped}%"
        conditions.append(or_(User.email.ilike(pattern, escape="\\"), User.full_name.ilike(pattern, escape="\\")))
    if role is not None:
        conditions.append(_role_filter(role))
    if user_status is not None:
        conditions.append(User.status == user_status)

    total = db.scalar(select(func.count()).select_from(User).where(*conditions)) or 0
    users = db.scalars(
        select(User)
        .where(*conditions)
        .order_by(User.created_at.desc(), User.id)
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return UserPage(items=to_admin_user_outs(db, list(users)), total=total, page=page, page_size=page_size)


def _require_other_entity_admins(db: Session, user: User) -> None:
    """Disabling or deleting an account must not leave any of its organizations without an entity admin."""
    for membership in db.scalars(
        select(OrganizationMember).where(
            OrganizationMember.user_id == user.id,
            OrganizationMember.role == MemberRole.ENTITY_ADMIN,
            OrganizationMember.status == MemberStatus.ACTIVE,
        )
    ):
        require_another_admin(db, membership)


@router.post("", response_model=AdminUserCreated, status_code=status.HTTP_201_CREATED)
def create_user(body: AdminUserCreate, admin: PlatformAdmin, db: DbSession) -> AdminUserCreated:
    """Create an account with a temporary password, returned once. Like a staff account or an admin reset,
    the new user must replace it before doing anything else (there is no email delivery)."""
    temporary_password = secrets.token_urlsafe(12)  # 16 URL-safe characters, ~96 bits
    user = User(
        email=body.email, full_name=body.full_name, password_hash=hash_password(temporary_password),
        role=body.role, must_change_password=True,
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise ApiError(409, "email_taken", "An account with this email already exists.") from exc
    record_audit(db, admin, "user.created", "user", user.id, {"email": user.email, "role": str(user.role)})
    db.commit()
    return AdminUserCreated(user=to_admin_user_outs(db, [user])[0], temporary_password=temporary_password)


@router.get("/{user_id}", response_model=AdminUserOut)
def get_user(user_id: uuid.UUID, _: PlatformAdmin, db: DbSession) -> AdminUserOut:
    return to_admin_user_outs(db, [_get_user(db, user_id)])[0]


@router.patch("/{user_id}", response_model=AdminUserOut)
def update_user(user_id: uuid.UUID, body: AdminUserUpdate, admin: PlatformAdmin, db: DbSession) -> AdminUserOut:
    user = _get_user(db, user_id)
    if user.id == admin.id and (
        (body.role is not None and body.role != UserRole.PLATFORM_ADMIN)
        or (body.status is not None and body.status != UserStatus.ACTIVE)
    ):
        # Keeps at least one working platform admin and stops an accidental self-lockout.
        raise ApiError(409, "cannot_demote_self", "You cannot remove your own admin role or disable yourself.")
    if (body.role is not None and body.role != UserRole.PLATFORM_ADMIN) or body.status == UserStatus.DISABLED:
        _require_another_platform_admin(db, user)
    if body.status == UserStatus.DISABLED and user.status != UserStatus.DISABLED:
        _require_other_entity_admins(db, user)

    changes: dict[str, list] = {}
    for field in ("email", "full_name", "role", "status"):
        new = getattr(body, field)
        old = getattr(user, field)
        if new is not None and new != old:
            changes[field] = [str(old), str(new)]
            setattr(user, field, new)
    if not changes:
        return to_admin_user_outs(db, [user])[0]

    record_audit(db, admin, "user.updated", "user", user.id, {"changes": changes})
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise ApiError(409, "email_taken", "An account with this email already exists.") from exc
    # After the flush, so a taken email surfaces above as 409 instead of failing inside this statement's autoflush.
    if "status" in changes and user.status == UserStatus.DISABLED:  # don't let old sessions revive on re-enable
        db.execute(
            update(UserSession)
            .where(UserSession.user_id == user.id, UserSession.revoked_at.is_(None))
            .values(revoked_at=func.now())
        )
    notices = account_notice(db, user.id, "account.updated") if user.id != admin.id else []
    db.commit()
    publish_notices(notices)
    return to_admin_user_outs(db, [user])[0]


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(user_id: uuid.UUID, admin: PlatformAdmin, db: DbSession) -> None:
    """Really delete the account: sessions, memberships, watchlists and notifications go with it (DB cascades).
    Service records keep the stored staff-name snapshot with staff_id set to NULL."""
    user = _get_user(db, user_id)
    if user.id == admin.id:
        raise ApiError(409, "cannot_delete_self", "You cannot delete your own account.")
    if user.role == UserRole.PLATFORM_ADMIN:
        _require_another_platform_admin(db, user)
    _require_other_entity_admins(db, user)
    memberships = [
        {"organization_id": str(org.id), "organization_name": org.name, "role": str(m.role), "status": str(m.status)}
        for m, org in memberships_by_user(db, [user.id])[user.id]
    ]
    record_audit(
        db, admin, "user.deleted", "user", user.id,
        {"email": user.email, "full_name": user.full_name, "role": str(user.role), "memberships": memberships},
    )
    db.expunge(user)
    db.execute(delete(User).where(User.id == user_id))
    db.commit()


@router.post("/{user_id}/reset-password", response_model=PasswordReset)
def reset_password(user_id: uuid.UUID, admin: PlatformAdmin, db: DbSession) -> PasswordReset:
    """Give a locked-out user a temporary password (there is no email reset). It is returned once, every
    session is ended, and the user must replace it before doing anything else. Only platform admins can do
    this: an entity admin could otherwise take over a member's personal account."""
    user = _get_user(db, user_id)
    if user.id == admin.id:
        raise ApiError(409, "cannot_reset_self", "Change your own password from your profile.")
    temporary_password = secrets.token_urlsafe(12)
    user.password_hash = hash_password(temporary_password)
    user.must_change_password = True
    revoke_all_sessions(db, user.id)
    record_audit(db, admin, "user.password_reset", "user", user.id, {"email": user.email})
    notices = account_notice(db, user.id, "account.password_reset")
    db.commit()
    publish_notices(notices)
    return PasswordReset(temporary_password=temporary_password)


@router.patch("/{user_id}/memberships/{membership_id}", response_model=AdminUserOut)
def update_membership_role(
    user_id: uuid.UUID, membership_id: uuid.UUID, body: MembershipRoleUpdate, admin: PlatformAdmin, db: DbSession
) -> AdminUserOut:
    """Switch a member between entity_admin and entity_staff. Adding/removing members is NA-04."""
    user = _get_user(db, user_id)
    membership = db.scalar(
        select(OrganizationMember).where(OrganizationMember.id == membership_id, OrganizationMember.user_id == user.id)
    )
    if membership is None:
        raise ApiError(404, "membership_not_found", "Membership not found for this user.")
    if membership.role != body.role:
        if body.role == MemberRole.ENTITY_STAFF:
            require_another_admin(db, membership)
        record_audit(
            db, admin, "membership.role_changed", "organization_member", membership.id,
            {"user_id": str(user.id), "organization_id": str(membership.organization_id),
             "changes": {"role": [str(membership.role), str(body.role)]}},
        )
        membership.role = body.role
        organization = db.get(Organization, membership.organization_id)
        notices = member_notice(db, organization, user.id, "membership.updated") if organization is not None else []
        db.commit()
        publish_notices(notices)
    return to_admin_user_outs(db, [user])[0]
