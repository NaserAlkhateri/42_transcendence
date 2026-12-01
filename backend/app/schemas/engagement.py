import uuid
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, StrictBool


class WatchCreate(BaseModel):
    vin: str = Field(max_length=40)


class WatchUpdate(BaseModel):
    """Switch alerts for one watched VIN on or off. The watch itself stays."""

    notifications_enabled: StrictBool


class WatchlistItem(BaseModel):
    """One watched VIN, with just enough history for the list to be useful on its own."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    vin: str
    created_at: datetime
    notifications_enabled: bool
    make: str | None
    model: str | None
    model_year: int | None
    record_count: int
    latest_service_date: date | None
    # Records added since the watch started: what the alerts were about.
    new_record_count: int


class WatchlistOut(BaseModel):
    items: list[WatchlistItem]
    total: int


class WatchStatus(BaseModel):
    """Whether the signed-in user watches one VIN. The page asks this before showing Watch or Unwatch."""

    vin: str
    watching: bool
    notifications_enabled: bool
