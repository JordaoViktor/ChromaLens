from __future__ import annotations

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from chromalens import main as main_module
from chromalens.main import app
from chromalens.vision.decode import MAX_ENCODED_BYTES
from tests.test_vision import encode_jpeg, encode_png, solid


@pytest.fixture()
def client() -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client


def test_healthz(client: TestClient) -> None:
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_analyze_png_schema(client: TestClient) -> None:
    png = encode_png(solid(32, 32, (59, 130, 246)))
    response = client.post(
        "/api/v1/color/analyze",
        files={"image": ("roi.png", png, "image/png")},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["hex"] == "#3B82F6"
    assert body["rgb"] == {"r": 59, "g": 130, "b": 246}
    assert body["hsl"] == {"h": 217, "s": 91, "l": 60}
    assert body["quality"]["sample_pixels"] == 1024
    assert isinstance(body["quality"]["flags"], list)
    assert isinstance(body["processing_ms"], int | float)


def test_analyze_jpeg(client: TestClient) -> None:
    jpeg = encode_jpeg(solid(32, 32, (59, 130, 246)))
    response = client.post(
        "/api/v1/color/analyze",
        files={"image": ("roi.jpg", jpeg, "image/jpeg")},
    )
    assert response.status_code == 200
    rgb = response.json()["rgb"]
    assert abs(rgb["r"] - 59) <= 4 and abs(rgb["g"] - 130) <= 4 and abs(rgb["b"] - 246) <= 4


def test_missing_image_is_422(client: TestClient) -> None:
    response = client.post("/api/v1/color/analyze", data={"other": "x"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_request"


def test_empty_image_is_400(client: TestClient) -> None:
    response = client.post(
        "/api/v1/color/analyze",
        files={"image": ("roi.png", b"", "image/png")},
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "empty_image"


def test_unsupported_media_type_is_415(client: TestClient) -> None:
    response = client.post(
        "/api/v1/color/analyze",
        files={"image": ("roi.webp", b"RIFF0000WEBP", "image/webp")},
    )
    assert response.status_code == 415
    assert response.json()["error"]["code"] == "unsupported_media_type"


def test_invalid_image_is_415(client: TestClient) -> None:
    response = client.post(
        "/api/v1/color/analyze",
        files={"image": ("roi.png", b"not an image", "image/png")},
    )
    assert response.status_code == 415


def test_oversized_upload_is_413(client: TestClient) -> None:
    payload = b"\x89PNG" + b"0" * (MAX_ENCODED_BYTES + 1)
    response = client.post(
        "/api/v1/color/analyze",
        files={"image": ("roi.png", payload, "image/png")},
    )
    assert response.status_code == 413
    assert response.json()["error"]["code"] in {"image_too_large", "request_too_large"}


def test_overload_returns_503(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    acquired = main_module._analysis_slots.acquire(blocking=False)
    assert acquired
    try:
        remaining = main_module.MAX_CONCURRENT_ANALYSES - 1
        extra = []
        for _ in range(remaining):
            assert main_module._analysis_slots.acquire(blocking=False)
            extra.append(True)
        png = encode_png(solid(8, 8, (10, 10, 10)))
        response = client.post(
            "/api/v1/color/analyze",
            files={"image": ("roi.png", png, "image/png")},
        )
        assert response.status_code == 503
        assert response.json()["error"]["code"] == "overloaded"
    finally:
        while True:
            try:
                main_module._analysis_slots.release()
            except ValueError:
                break


def test_no_frame_persistence(client: TestClient) -> None:
    png = encode_png(solid(8, 8, (1, 2, 3)))
    first = client.post("/api/v1/color/analyze", files={"image": ("roi.png", png, "image/png")})
    assert first.status_code == 200
    second = client.post("/api/v1/color/analyze", files={"image": ("roi.png", png, "image/png")})
    assert second.status_code == 200
    assert first.json()["hex"] == second.json()["hex"]
