"""Consumer watchlist (HA-04): watch any valid VIN, including one nobody has recorded yet.

The partner watchlist (`partner_watchlists`, NA-05) is a separate thing keyed by API key; this one is keyed
by user. Watching a VIN with no history creates its `vehicles` row, so the timeline keeps answering
`vehicle: null` until the first record exists (`services.timeline.has_history`).

Alerts are not sent from here: records, corrections and imports already store a `record.added` notice for
every watcher with `notifications_enabled` (`services.record_notifications`, VE-05). This module only edits
the rows that pipeline reads.
"""

import uuid

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import ServiceRecord, Vehicle, Watchlist
from app.schemas.engagement import WatchlistItem

#: One account cannot watch more VINs than this (keeps the alert fan-out bounded).
MAX_WATCHES_PER_USER = 100


def get_or_create_vehicle(db: Session, vin: str) -> Vehicle:
    """The vehicle row for a normalized VIN, creating an empty one if this VIN has no history yet."""
    vehicle = db.scalar(select(Vehicle).where(Vehicle.vin == vin))
    if vehicle is not None:
        return vehicle
    try:
        with db.begin_nested():  # a savepoint, so losing the race below keeps the rest of the transaction
            vehicle = Vehicle(vin=vin)
            db.add(vehicle)
    except IntegrityError:  # someone recorded or watched this VIN at the same moment
        vehicle = db.scalar(select(Vehicle).where(Vehicle.vin == vin))
    return vehicle


def watch_count(db: Session, user_id: uuid.UUID) -> int:
    return db.scalar(select(func.count()).where(Watchlist.user_id == user_id)) or 0


def find_watch(db: Session, user_id: uuid.UUID, vin: str) -> Watchlist | None:
    return db.scalar(
        select(Watchlist).join(Vehicle, Vehicle.id == Watchlist.vehicle_id).where(
            Watchlist.user_id == user_id, Vehicle.vin == vin
        )
    )


def list_watchlist(db: Session, user_id: uuid.UUID, vin: str | None = None) -> list[WatchlistItem]:
    """Newest watch first (or only the one for `vin`), each with its record counts. `new_record_count`
    counts records added after the watch started, which is what the alerts were about."""
    record_count = (
        select(func.count()).where(ServiceRecord.vehicle_id == Watchlist.vehicle_id)
        .correlate(Watchlist).scalar_subquery()
    )
    new_count = (
        select(func.count())
        .where(ServiceRecord.vehicle_id == Watchlist.vehicle_id, ServiceRecord.created_at > Watchlist.created_at)
        .correlate(Watchlist).scalar_subquery()
    )
    latest = (
        select(func.max(ServiceRecord.service_date)).where(ServiceRecord.vehicle_id == Watchlist.vehicle_id)
        .correlate(Watchlist).scalar_subquery()
    )
    query = (
        select(Watchlist, Vehicle, record_count, new_count, latest)
        .join(Vehicle, Vehicle.id == Watchlist.vehicle_id)
        .where(Watchlist.user_id == user_id)
        .order_by(Watchlist.created_at.desc(), Watchlist.id)
    )
    if vin is not None:
        query = query.where(Vehicle.vin == vin)
    return [
        WatchlistItem(
            id=watch.id,
            vin=vehicle.vin,
            created_at=watch.created_at,
            notifications_enabled=watch.notifications_enabled,
            make=vehicle.make,
            model=vehicle.model,
            model_year=vehicle.model_year,
            record_count=records,
            latest_service_date=latest_date,
            new_record_count=new_records,
        )
        for watch, vehicle, records, new_records, latest_date in db.execute(query).all()
    ]
