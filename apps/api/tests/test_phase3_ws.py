from __future__ import annotations

import json
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from chromalens import main as main_module
from chromalens.main import app
from chromalens.vision.decode import MAX_ENCODED_BYTES
from tests.test_vision import encode_jpeg, encode_png, solid

WS_URL = "/api/v1/color/stream"
LOCAL_ORIGIN = {"origin": "http://localhost:3000"}


@pytest.fixture()
def client() -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client


def test_ws_analyze_ping_and_sequential_frames(client: TestClient) -> None:
    png = encode_png(solid(16, 16, (59, 130, 246)))
    with client.websocket_connect(WS_URL, headers=LOCAL_ORIGIN) as ws:
        ws.send_text(json.dumps({"type": "ping"}))
        assert ws.receive_json() == {"type": "pong"}

        ws.send_bytes(png)
        result = ws.receive_json()
        assert result["hex"] == "#3B82F6"
        assert result["rgb"] == {"r": 59, "g": 130, "b": 246}
        assert result["hsl"] == {"h": 217, "s": 91, "l": 60}
        assert result["quality"]["sample_pixels"] == 256
        assert "processing_ms" in result

        ws.send_bytes(png)
        ws.send_bytes(encode_jpeg(solid(16, 16, (255, 0, 0))))
        first = ws.receive_json()
        second = ws.receive_json()
        assert first["hex"] == "#3B82F6"
        assert second["rgb"]["r"] >= 250 and second["rgb"]["g"] <= 5


def test_ws_rejects_disallowed_and_missing_origin(client: TestClient) -> None:
    with (
        pytest.raises(WebSocketDisconnect) as exc,
        client.websocket_connect(WS_URL, headers={"origin": "https://evil.example"}) as ws,
    ):
        ws.receive_json()
    assert exc.value.code == 1008

    with (
        pytest.raises(WebSocketDisconnect),
        client.websocket_connect(WS_URL) as ws,
    ):
        ws.receive_json()


def test_ws_origin_allowlist_env(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CHROMALENS_ALLOWED_ORIGINS", "https://192.168.1.43:8443, https://app.local")
    png = encode_png(solid(8, 8, (0, 255, 0)))
    with client.websocket_connect(WS_URL, headers={"origin": "https://192.168.1.43:8443"}) as ws:
        ws.send_bytes(png)
        assert ws.receive_json()["hex"] == "#00FF00"

    with (
        pytest.raises(WebSocketDisconnect),
        client.websocket_connect(WS_URL, headers=LOCAL_ORIGIN) as ws,
    ):
        ws.receive_json()


def test_ws_size_and_format_errors_keep_connection_alive(client: TestClient) -> None:
    png = encode_png(solid(8, 8, (10, 20, 30)))
    with client.websocket_connect(WS_URL, headers=LOCAL_ORIGIN) as ws:
        ws.send_bytes(b"x" * (MAX_ENCODED_BYTES + 1))
        oversized = ws.receive_json()
        assert oversized["error"]["code"] == "image_too_large"

        ws.send_bytes(b"not-an-image")
        invalid = ws.receive_json()
        assert invalid["error"]["code"] == "unsupported_media_type"

        ws.send_text("hello")
        unsupported = ws.receive_json()
        assert unsupported["error"]["code"] == "unsupported_message"

        ws.send_bytes(png)
        assert ws.receive_json()["hex"] == "#0A141E"


def test_ws_overload_returns_error_and_recovers(client: TestClient) -> None:
    png = encode_png(solid(8, 8, (59, 130, 246)))
    acquired = 0
    try:
        while main_module._analysis_slots.acquire(blocking=False):
            acquired += 1
        with client.websocket_connect(WS_URL, headers=LOCAL_ORIGIN) as ws:
            ws.send_bytes(png)
            assert ws.receive_json()["error"]["code"] == "overloaded"
    finally:
        for _ in range(acquired):
            main_module._analysis_slots.release()

    with client.websocket_connect(WS_URL, headers=LOCAL_ORIGIN) as ws:
        ws.send_bytes(png)
        assert ws.receive_json()["hex"] == "#3B82F6"


def test_ws_disconnect_releases_resources(client: TestClient) -> None:
    png = encode_png(solid(8, 8, (59, 130, 246)))
    with client.websocket_connect(WS_URL, headers=LOCAL_ORIGIN) as ws:
        ws.send_bytes(png)
        assert ws.receive_json()["hex"] == "#3B82F6"

    acquired = 0
    try:
        while main_module._analysis_slots.acquire(blocking=False):
            acquired += 1
        assert acquired == main_module.MAX_CONCURRENT_ANALYSES
    finally:
        for _ in range(acquired):
            main_module._analysis_slots.release()
