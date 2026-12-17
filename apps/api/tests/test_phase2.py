from __future__ import annotations

from collections.abc import Iterator

import numpy as np
import pytest
from fastapi.testclient import TestClient

from chromalens.main import app
from chromalens.vision.color import delta_e_2000, nearest_named_color
from chromalens.vision.palette import dominant_palette, grabcut_foreground_mask
from chromalens.vision.palette_analyze import analyze_palette_bytes, analyze_palette_pixels
from tests.test_vision import encode_jpeg, encode_png, solid


@pytest.fixture()
def client() -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client


def three_bands(width: int = 180, height: int = 90) -> np.ndarray:
    image = np.zeros((height, width, 3), dtype=np.uint8)
    third = width // 3
    image[:, :third] = (255, 0, 0)
    image[:, third : 2 * third] = (0, 255, 0)
    image[:, 2 * third :] = (0, 0, 255)
    return image


def test_delta_e_2000_sharma_reference_vectors() -> None:
    vectors = [
        ((50.0, 2.6772, -79.7751), (50.0, 0.0, -82.7485), 2.0425),
        ((50.0, 3.1571, -77.2803), (50.0, 0.0, -82.7485), 2.8615),
        ((50.0, 2.8361, -74.0200), (50.0, 0.0, -82.7485), 3.4412),
        ((50.0, -1.3802, -84.2814), (50.0, 0.0, -82.7485), 1.0000),
        ((63.0109, -31.0961, -5.8663), (62.8187, -29.7946, -4.0864), 1.26296),
        ((2.0776, 0.0795, -1.1350), (0.9033, -0.0636, -0.5514), 0.9082),
    ]
    for lab1, lab2, expected in vectors:
        assert delta_e_2000(lab1, lab2) == pytest.approx(expected, abs=0.0002)


def test_nearest_named_color() -> None:
    name, hex_value, delta = nearest_named_color((255, 0, 0))
    assert name == "red"
    assert hex_value == "#FF0000"
    assert delta == pytest.approx(0.0, abs=0.01)

    blue_name, _, blue_delta = nearest_named_color((59, 130, 246))
    assert isinstance(blue_name, str) and blue_name
    assert blue_delta >= 0.0


def test_analyze_includes_named_color(client: TestClient) -> None:
    response = client.post(
        "/api/v1/color/analyze",
        files={"image": ("roi.png", encode_png(solid(16, 16, (255, 0, 0))), "image/png")},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["nearest_named_color"]["name"] == "red"
    assert body["nearest_named_color"]["hex"] == "#FF0000"


def test_dominant_palette_three_exact_colors() -> None:
    pixels = three_bands().reshape(-1, 3)
    palette = dominant_palette(pixels, 3)
    assert len(palette) == 3
    rgb_set = {rgb for rgb, _ in palette}
    assert rgb_set == {(255, 0, 0), (0, 255, 0), (0, 0, 255)}
    total = sum(percentage for _, percentage in palette)
    assert total == pytest.approx(100.0, abs=0.3)


def test_dominant_palette_is_deterministic_and_handles_fewer_unique_colors() -> None:
    rng = np.random.default_rng(7)
    pixels = rng.integers(0, 256, size=(200, 3), dtype=np.uint8)
    first = dominant_palette(pixels, 4)
    second = dominant_palette(pixels, 4)
    assert first == second

    flat = solid(16, 16, (10, 20, 30)).reshape(-1, 3)
    result = dominant_palette(flat, 5)
    assert result == [((10, 20, 30), 100.0)]


def test_dominant_palette_rejects_invalid_k() -> None:
    with pytest.raises(ValueError):
        dominant_palette(three_bands().reshape(-1, 3), 2)
    with pytest.raises(ValueError):
        dominant_palette(three_bands().reshape(-1, 3), 6)


def test_palette_pixels_with_jpeg_like_tolerance() -> None:
    image = three_bands()
    jpeg = encode_jpeg(image)
    result = analyze_palette_bytes(jpeg, "image/jpeg", k=3)
    assert len(result.colors) == 3
    hexes = {color.hex for color in result.colors}
    assert len(hexes) == 3
    assert sum(color.percentage for color in result.colors) == pytest.approx(100.0, abs=0.5)


def test_grabcut_foreground_mask_selects_center_square() -> None:
    image = solid(64, 64, (220, 30, 30))
    image[20:44, 20:44] = (20, 40, 230)
    mask = grabcut_foreground_mask(image, (0.25, 0.25, 0.5, 0.5))
    selected = image[mask]
    blue_dominant = np.mean(selected[:, 2] > 150)
    assert selected.shape[0] > 0
    assert blue_dominant > 0.8


def test_foreground_palette_uses_mask() -> None:
    image = solid(64, 64, (220, 30, 30))
    image[20:44, 20:44] = (20, 40, 230)
    result = analyze_palette_pixels(image, k=3, foreground=True, rect=(0.25, 0.25, 0.5, 0.5))
    assert result.used_foreground_mask is True
    assert 0 < result.foreground_pixels < 64 * 64
    assert result.colors[0].rgb.b > 150
    assert result.colors[0].percentage > 80


def test_palette_endpoint_schema(client: TestClient) -> None:
    png = encode_png(three_bands())
    response = client.post(
        "/api/v1/color/palette",
        files={"image": ("frame.png", png, "image/png")},
        data={"k": "3"},
    )
    assert response.status_code == 200
    body = response.json()
    assert len(body["colors"]) == 3
    assert body["used_foreground_mask"] is False
    assert body["foreground_pixels"] == 0
    assert body["sample_pixels"] == 180 * 90
    assert sum(color["percentage"] for color in body["colors"]) == pytest.approx(100.0, abs=0.3)
    for color in body["colors"]:
        assert set(color.keys()) == {"hex", "rgb", "hsl", "percentage", "nearest_named_color"}


def test_palette_endpoint_foreground_and_default_k(client: TestClient) -> None:
    image = solid(64, 64, (220, 30, 30))
    image[20:44, 20:44] = (20, 40, 230)
    png = encode_png(image)
    default_response = client.post(
        "/api/v1/color/palette", files={"image": ("frame.png", png, "image/png")}
    )
    assert default_response.status_code == 200
    assert 1 <= len(default_response.json()["colors"]) <= 3

    response = client.post(
        "/api/v1/color/palette",
        files={"image": ("frame.png", png, "image/png")},
        data={"k": "4", "foreground": "true", "rect": "0.25,0.25,0.5,0.5"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["used_foreground_mask"] is True
    assert body["foreground_pixels"] > 0
    assert body["colors"][0]["rgb"]["b"] > 150


def test_palette_endpoint_validation(client: TestClient) -> None:
    png = encode_png(three_bands())
    bad_k = client.post(
        "/api/v1/color/palette",
        files={"image": ("frame.png", png, "image/png")},
        data={"k": "7"},
    )
    assert bad_k.status_code == 422
    assert bad_k.json()["error"]["code"] == "invalid_k"

    missing_rect = client.post(
        "/api/v1/color/palette",
        files={"image": ("frame.png", png, "image/png")},
        data={"foreground": "true"},
    )
    assert missing_rect.status_code == 422
    assert missing_rect.json()["error"]["code"] == "invalid_rect"

    bad_rect = client.post(
        "/api/v1/color/palette",
        files={"image": ("frame.png", png, "image/png")},
        data={"foreground": "true", "rect": "0.9,0.9,0.5,0.5"},
    )
    assert bad_rect.status_code == 422
    assert bad_rect.json()["error"]["code"] == "invalid_rect"

    invalid_image = client.post(
        "/api/v1/color/palette",
        files={"image": ("frame.png", b"not an image", "image/png")},
    )
    assert invalid_image.status_code == 415

    empty_image = client.post(
        "/api/v1/color/palette",
        files={"image": ("frame.png", b"", "image/png")},
    )
    assert empty_image.status_code == 400


def test_palette_endpoint_no_frame_persistence(client: TestClient) -> None:
    png = encode_png(three_bands())
    first = client.post("/api/v1/color/palette", files={"image": ("frame.png", png, "image/png")})
    second = client.post("/api/v1/color/palette", files={"image": ("frame.png", png, "image/png")})
    assert first.status_code == 200 and second.status_code == 200
    assert [c["hex"] for c in first.json()["colors"]] == [c["hex"] for c in second.json()["colors"]]
