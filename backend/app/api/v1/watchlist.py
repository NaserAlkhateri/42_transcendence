"""Consumer watchlist routes (HA-04), under /api/v1/me/watchlist.

Everything here is scoped to the signed-in user: there is no route that reads or changes anyone else's
watchlist. VINs are the identifier, so the UI never has to hold watch ids. The VIN is validated and
normalized here whatever the client sent. Alerts for new records come from the VE-05 notification pipeline,
which reads `watchlists.notifications_enabled`.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.dependencies import CurrentUser
from app.core.errors import ApiError
from app.db.session import get_db
from app.models import User, Watchlist
from app.schemas.engagement import WatchCreate, WatchlistItem, WatchlistOut, WatchStatus, WatchUpdate
from app.services.vin import InvalidVinError, normalize_vin
from app.services.watchlist import (
    MAX_WATCHES_PER_USER,
    find_watch,
    get_or_create_vehicle,
    list_watchlist,
    watch_count,
)

router = APIRouter(prefix="/me/watchlist", tags=["watchlist"])

DbSession = Annotated[Session, Depends(get_db)]


def canonical_vin(raw: str) -> str:
    try:
        return normalize_vin(raw)
    except InvalidVinError as exc:
        raise ApiError(422, "invalid_vin", str(exc)) from exc


def own_watch(db: Session, user: User, vin: str) -> Watchlist:
    """The caller's watch on `vin`. Someone else's watch is indistinguishable from none (404)."""
    watch = find_watch(db, user.id, vin)
    if watch is None:
        raise ApiError(404, "not_watching", "You are not watching this VIN.")
    return watch


def one_item(db: Session, user: User, vin: str) -> WatchlistItem:
    items = list_watchlist(db, user.id, vin)
    if not items:
        raise ApiError(404, "not_watching", "You are not watching this VIN.")
    return items[0]


@router.get("", response_model=WatchlistOut)
def get_watchlist(user: CurrentUser, db: DbSession) -> WatchlistOut:
    """Your watched VINs, newest first."""
    items = list_watchlist(db, user.id)
    return WatchlistOut(items=items, total=len(items))


@router.get("/{vin}", response_model=WatchStatus)
def get_watch_status(vin: str, user: CurrentUser, db: DbSession) -> WatchStatus:
    """Whether you watch this VIN. Answers 200 either way so the button can render without an error path."""
    canonical = canonical_vin(vin)
    watch = find_watch(db, user.id, canonical)
    return WatchStatus(
        vin=canonical,
        watching=watch is not None,
        notifications_enabled=watch.notifications_enabled if watch else True,
    )


@router.post("", response_model=WatchlistItem, status_code=status.HTTP_201_CREATED)
def watch_vin(body: WatchCreate, user: CurrentUser, db: DbSession) -> WatchlistItem:
    """Watch any valid VIN, including one with no service history yet. Alerts start switched on."""
    vin = canonical_vin(body.vin)
    if find_watch(db, user.id, vin) is not None:
        raise ApiError(409, "already_watching", "You are already watching this VIN.")
    if watch_count(db, user.id) >= MAX_WATCHES_PER_USER:
        raise ApiError(
            409, "watch_limit_reached", f"You can watch up to {MAX_WATCHES_PER_USER} VINs. Remove one to add another."
        )
    vehicle = get_or_create_vehicle(db, vin)
    try:
        with db.begin_nested():
            db.add(Watchlist(user_id=user.id, vehicle_id=vehicle.id))
    except IntegrityError as exc:  # the same user watched it from another tab at the same moment
        raise ApiError(409, "already_watching", "You are already watching this VIN.") from exc
    db.commit()
    return one_item(db, user, vin)


@router.patch("/{vin}", response_model=WatchlistItem)
def update_watch(vin: str, body: WatchUpdate, user: CurrentUser, db: DbSession) -> WatchlistItem:
    """Switch alerts for a watched VIN on or off. With alerts off the VIN stays on the list but new records
    no longer create notifications."""
    canonical = canonical_vin(vin)
    watch = own_watch(db, user, canonical)
    watch.notifications_enabled = body.notifications_enabled
    db.commit()
    return one_item(db, user, canonical)


@router.delete("/{vin}", status_code=status.HTTP_204_NO_CONTENT)
def unwatch_vin(vin: str, user: CurrentUser, db: DbSession) -> None:
    """Stop watching. The vehicle row stays: another user may watch the same VIN, and records may follow."""
    watch = own_watch(db, user, canonical_vin(vin))
    db.delete(watch)
    db.commit()
