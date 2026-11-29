import asyncio
from types import SimpleNamespace

import httpx
import pytest
from fastapi.testclient import TestClient

from app.api.v1 import vehicles
from app.services import vin_decode

VIN = "5UXWX7C50BA123456"
URL = f"/api/v1/vehicles/{VIN}/decode"


def provider_result(**fields) -> dict:
    return {"Results": [{"VIN": VIN, "ErrorCode": "1", "Make": " BMW ", "Model": "X3",
                         "ModelYear": "2011", "Owner": "ignored", **fields}]}


def test_vpic_normalizes_and_caches_only_vehicle_details(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []

    async def fetch(vin: str) -> object:
        calls.append(vin)
        return provider_result()

    monkeypatch.setattr(vin_decode, "_fetch_vpic", fetch)
    response = client.get("/api/v1/vehicles/5ux-wx7c50ba123456/decode")
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-store"
    assert response.json() == {
        "vin": VIN, "make": "BMW", "model": "X3", "model_year": 2011, "source": "vpic", "model_year_candidates": [],
    }
    assert client.get(URL).json() == response.json()
    assert client.get("/api/v1/vehicles/INVALID/decode").json()["error"]["code"] == "invalid_vin"
    assert calls == [VIN]


@pytest.mark.parametrize("payload", [None, {"Results": []}, provider_result(VIN="JTMHX01J5M4012345"),
                                      provider_result(ErrorCode="6,7")])
def test_unusable_vpic_response_keeps_offline_result(client: TestClient, monkeypatch: pytest.MonkeyPatch, payload) -> None:
    async def fetch(_vin: str) -> object:
        return payload

    monkeypatch.setattr(vin_decode, "_fetch_vpic", fetch)
    assert client.get(URL).json() == vin_decode.decode_offline(VIN).model_dump(mode="json")


def test_vpic_disabled_does_not_make_an_external_request(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    async def fetch(_vin: str) -> object:
        pytest.fail("Внешний запрос запрещён настройкой VPIC_ENABLED")

    monkeypatch.setattr(vin_decode, "_fetch_vpic", fetch)
    monkeypatch.setattr(vehicles, "get_settings", lambda: SimpleNamespace(vpic_enabled=False))
    assert client.get(URL).json()["source"] == "offline"


def test_timeout_falls_back_and_retries_after_short_cache(monkeypatch: pytest.MonkeyPatch) -> None:
    now = 100.0
    calls = 0

    async def fetch(_vin: str) -> object:
        nonlocal calls
        calls += 1
        if calls == 1:
            await asyncio.sleep(30)
        return provider_result()

    monkeypatch.setattr(vin_decode, "_fetch_vpic", fetch)
    monkeypatch.setattr(vin_decode, "_VPIC_TIMEOUT_SECONDS", 0.01)
    monkeypatch.setattr(vin_decode, "monotonic", lambda: now)

    async def exercise() -> None:
        nonlocal now
        decoder = vin_decode.VinDecoder()
        assert (await decoder.decode(VIN, enabled=True)).source == "offline"
        assert (await decoder.decode(VIN, enabled=True)).source == "offline"
        assert calls == 1
        now += vin_decode._RETRY_SECONDS + 1
        assert (await decoder.decode(VIN, enabled=True)).source == "vpic"
        assert calls == 2
        now += vin_decode._CACHE_SECONDS + 1
        assert (await decoder.decode(VIN, enabled=True)).source == "vpic"
        assert calls == 3

    asyncio.run(exercise())


def test_concurrent_same_vin_lookups_share_one_request(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = 0

    async def fetch(_vin: str) -> object:
        nonlocal calls
        calls += 1
        await asyncio.sleep(0)
        return provider_result()

    monkeypatch.setattr(vin_decode, "_fetch_vpic", fetch)

    async def exercise() -> None:
        decoder = vin_decode.VinDecoder()
        left, right = await asyncio.gather(decoder.decode(VIN, enabled=True), decoder.decode(VIN, enabled=True))
        assert left == right and left.model == "X3"
        assert calls == 1

    asyncio.run(exercise())


def test_vpic_rate_limit_pauses_other_vin_requests(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []

    async def fetch(vin: str) -> object:
        calls.append(vin)
        request = httpx.Request("GET", "https://vpic.nhtsa.dot.gov/")
        httpx.Response(429, request=request).raise_for_status()

    monkeypatch.setattr(vin_decode, "_fetch_vpic", fetch)

    async def exercise() -> None:
        decoder = vin_decode.VinDecoder()
        assert (await decoder.decode(VIN, enabled=True)).source == "offline"
        assert (await decoder.decode("JTMHX01J5M4012345", enabled=True)).make == "Toyota"
        assert calls == [VIN]

    asyncio.run(exercise())


def test_vpic_request_uses_fixed_https_origin_and_only_vin(monkeypatch: pytest.MonkeyPatch) -> None:
    real_client = httpx.AsyncClient

    def provider(request: httpx.Request) -> httpx.Response:
        assert str(request.url) == f"https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/{VIN}?format=json"
        assert request.method == "GET" and request.content == b""
        assert {"cookie", "authorization", "referer"}.isdisjoint(request.headers)
        return httpx.Response(200, json=provider_result())

    monkeypatch.setattr(vin_decode.httpx, "AsyncClient", lambda **kwargs: real_client(transport=httpx.MockTransport(provider), **kwargs))
    assert asyncio.run(vin_decode._fetch_vpic(VIN)) == provider_result()


def test_unknown_manufacturer_and_year_remain_empty() -> None:
    details = vin_decode.decode_offline("ZZZ00000000000000")
    assert details.make is None and details.model_year_candidates == ()
