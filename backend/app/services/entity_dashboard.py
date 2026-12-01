"""Entity dashboard (HA-06). Read-only aggregates over the append-only service history of one organisation.

Every query filters on `ServiceRecord.organization_id`, so nothing from another organisation is ever counted.
Records keep `staff_name` snapshots and a nullable `staff_id`: work by a deleted account stays visible, grouped
under the name it was submitted with."""

import uuid
from datetime import timedelta

from sqlalchemy import ColumnElement, case, func, select
from sqlalchemy.orm import Session

from app.core.time import uae_now
from app.models import MemberStatus, OrganizationMember, ServiceRecord, User
from app.schemas.entity_dashboard import OrganizationTotals, StaffActivity, SubmissionCounts

_is_correction = ServiceRecord.corrects_record_id.is_not(None)


def _count_columns() -> tuple[ColumnElement, ...]:
    return (
        func.count().label("records"),
        func.count().filter(_is_correction).label("corrections"),
        func.count().filter(ServiceRecord.is_mileage_flagged).label("mileage_flags"),
        func.max(ServiceRecord.created_at).label("last_submitted_at"),
    )


def _counts(row) -> dict:
    return {
        "records": row.records,
        "originals": row.records - row.corrections,
        "corrections": row.corrections,
        "mileage_flags": row.mileage_flags,
        "last_submitted_at": row.last_submitted_at,
    }


def organization_totals(db: Session, organization_id: uuid.UUID) -> OrganizationTotals:
    since = uae_now() - timedelta(days=30)
    row = db.execute(
        select(
            *_count_columns(),
            func.count(func.distinct(ServiceRecord.vehicle_id)).label("vehicles"),
            func.count().filter(ServiceRecord.created_at >= since).label("recent"),
        ).where(ServiceRecord.organization_id == organization_id)
    ).one()
    active_members = db.scalar(
        select(func.count()).select_from(OrganizationMember).where(
            OrganizationMember.organization_id == organization_id, OrganizationMember.status == MemberStatus.ACTIVE
        )
    ) or 0
    return OrganizationTotals(
        **_counts(row), vehicles=row.vehicles, submitted_last_30_days=row.recent, active_members=active_members
    )


def staff_totals(db: Session, organization_id: uuid.UUID, staff_id: uuid.UUID) -> SubmissionCounts:
    row = db.execute(
        select(*_count_columns()).where(
            ServiceRecord.organization_id == organization_id, ServiceRecord.staff_id == staff_id
        )
    ).one()
    return SubmissionCounts(**_counts(row))


def staff_activity(db: Session, organization_id: uuid.UUID) -> list[StaffActivity]:
    """Everyone who submitted for the organisation, plus members (active or not) who have not submitted yet.
    Most recent activity first, then by name."""
    # Deleted accounts (staff_id NULL) are told apart by the name snapshot; live accounts by id, so a renamed
    # user stays one row.
    snapshot = case((ServiceRecord.staff_id.is_(None), ServiceRecord.staff_name), else_=None)
    rows = db.execute(
        select(ServiceRecord.staff_id, snapshot.label("snapshot"), *_count_columns())
        .where(ServiceRecord.organization_id == organization_id)
        .group_by(ServiceRecord.staff_id, snapshot)
    ).all()
    members = {
        member.user_id: (member, name)
        for member, name in db.execute(
            select(OrganizationMember, User.full_name)
            .join(User, User.id == OrganizationMember.user_id)
            .where(OrganizationMember.organization_id == organization_id)
        ).all()
    }
    submitter_ids = [row.staff_id for row in rows if row.staff_id is not None and row.staff_id not in members]
    names = dict(db.execute(select(User.id, User.full_name).where(User.id.in_(submitter_ids))).all()) if submitter_ids else {}

    items: list[StaffActivity] = []
    seen: set[uuid.UUID] = set()
    for row in rows:
        member, member_name = members.get(row.staff_id, (None, None)) if row.staff_id else (None, None)
        if row.staff_id is not None:
            seen.add(row.staff_id)
        items.append(StaffActivity(
            **_counts(row),
            staff_id=row.staff_id,
            full_name=member_name or names.get(row.staff_id) or row.snapshot or "Unknown",
            role=member.role if member else None,
            member_status=member.status if member else None,
        ))
    for user_id, (member, name) in members.items():
        if user_id not in seen:
            items.append(StaffActivity(
                records=0, originals=0, corrections=0, mileage_flags=0, last_submitted_at=None,
                staff_id=user_id, full_name=name, role=member.role, member_status=member.status,
            ))
    items.sort(key=lambda item: item.full_name.casefold())
    items.sort(key=lambda item: item.last_submitted_at.timestamp() if item.last_submitted_at else float("-inf"), reverse=True)
    return items
