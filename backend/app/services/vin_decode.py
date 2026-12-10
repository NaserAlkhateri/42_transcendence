import asyncio
import json
from collections import OrderedDict
from datetime import date
from time import monotonic

import httpx

from app.schemas.vehicle import VinDecode

# WMI sample for makes common in the UAE and for the cars in the demo data.
_MAKE_BY_WMI = {
    wmi: make
    for make, identifiers in {
        "Audi": "WAU WA1",
        "BMW": "WBA WBS WBX 5UX",
        "Chevrolet": "1G1 1GN 3GN",
        "Ford": "1FA 1FM 1FT",
        "Honda": "JHM 1HG 2HG 5J6",
        "Hyundai": "KMH KM8 5NP",
        "Kia": "KNA KND 5XX",
        "Lexus": "JTH JTJ 2T2",
        "Mercedes-Benz": "WDB WDC WDD W1K W1N",
        "Mitsubishi": "JMB JMY JA4",
        "Nissan": "JN1 JN8 1N4 5N1",
        "Toyota": "JTD JTE JTM JTN 4T1 5TD",
        "Volkswagen": "WVW WVG 3VW",
    }.items()
    for wmi in identifiers.split()
}
_YEAR_CODES = "ABCDEFGHJKLMNPRSTVWXY123456789"
_VPIC_URL = "https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues"
_VPIC_TIMEOUT_SECONDS = 2.0
_MAX_RESPONSE_BYTES = 64 * 1024
_MAX_PENDING = 4
_MAX_CACHE_ENTRIES = 512
_CACHE_SECONDS = 24 * 60 * 60
_RETRY_SECONDS = 60


def decode_offline(vin: str) -> VinDecode:
    """Estimate the make and the possible model years from a normalised VIN."""
    year_index = _YEAR_CODES.find(vin[9])
    # Year codes repeat every 30 years. For imported cars we do not guess the cycle.
    years = tuple(range(1980 + year_index, date.today().year + 2, len(_YEAR_CODES))) if year_index >= 0 else ()
    return VinDecode(vin=vin, make=_MAKE_BY_WMI.get(vin[:3]), model=None, model_year=None,
                     source="offline", model_year_candidates=years)


def _text(value: object) -> str | None:
    if isinstance(value, str):
        normalized = " ".join(value.split())
        if 0 < len(normalized) <= 64 and normalized.lower() not in {"n/a", "none", "null", "not applicable", "unknown"}:
            return normalized
    return None


def _vpic_details(offline: VinDecode, payload: object) -> VinDecode:
    results = payload.get("Results") if isinstance(payload, dict) else None
    if not isinstance(results, list) or len(results) != 1 or not isinstance(results[0], dict):
        return offline
    result = results[0]
    errors = result.get("ErrorCode")
    # A check-digit mismatch is allowed for cars built outside the US market.
    if result.get("VIN") != offline.vin or not isinstance(errors, str) or errors.strip() not in {"0", "1"}:
        return offline

    make = _text(result.get("Make"))
    model = _text(result.get("Model"))
    raw_year = str(result.get("ModelYear", ""))
    year = int(raw_year) if len(raw_year) == 4 and raw_year.isascii() and raw_year.isdecimal() else 0
    model_year = year if 1980 <= year <= date.today().year + 1 else None
    if make is None and model is None and model_year is None:
        return offline
    return VinDecode(vin=offline.vin, make=make or offline.make, model=model, model_year=model_year,
                     source="vpic", model_year_candidates=() if model_year else offline.model_year_candidates)


async def _fetch_vpic(vin: str) -> object:
    async with httpx.AsyncClient(trust_env=False) as client:
        async with client.stream("GET", f"{_VPIC_URL}/{vin}", params={"format": "json"}) as response:
            response.raise_for_status()
            body = bytearray()
            async for chunk in response.aiter_bytes(chunk_size=8192):
                body.extend(chunk)
                if len(body) > _MAX_RESPONSE_BYTES:
                    raise ValueError("The vPIC response is larger than allowed")
            return json.loads(body)


class VinDecoder:
    """Per-process cache plus one shared task for concurrent requests for the same VIN."""

    def __init__(self) -> None:
        self._cache: OrderedDict[str, tuple[float, VinDecode]] = OrderedDict()
        self._pending: dict[str, asyncio.Task[VinDecode]] = {}
        self._backoff_until = 0.0

    async def decode(self, vin: str, *, enabled: bool) -> VinDecode:
        offline = decode_offline(vin)
        if not enabled:
            return offline

        cached = self._cache.get(vin)
        if cached and cached[0] > monotonic():
            self._cache.move_to_end(vin)
            return cached[1]
        task = self._pending.get(vin)
        if task is None:
            if len(self._pending) >= _MAX_PENDING or monotonic() < self._backoff_until:
                return offline
            task = asyncio.create_task(self._enrich(offline))
            self._pending[vin] = task
        return await asyncio.shield(task)

    async def _enrich(self, offline: VinDecode) -> VinDecode:
        try:
            try:
                async with asyncio.timeout(_VPIC_TIMEOUT_SECONDS):
                    details = _vpic_details(offline, await _fetch_vpic(offline.vin))
            except httpx.HTTPStatusError as error:
                if error.response.status_code in {429, 503}:
                    self._backoff_until = monotonic() + _RETRY_SECONDS
                details = offline
            except (TimeoutError, httpx.HTTPError, ValueError):
                details = offline

            ttl = _CACHE_SECONDS if details.source == "vpic" else _RETRY_SECONDS
            self._cache[offline.vin] = (monotonic() + ttl, details)
            self._cache.move_to_end(offline.vin)
            if len(self._cache) > _MAX_CACHE_ENTRIES:
                self._cache.popitem(last=False)
            return details
        finally:
            self._pending.pop(offline.vin, None)
