from __future__ import annotations

import cv2
import numpy as np

from chromalens.vision.analyze import analyze_image_bytes, analyze_rgb_array
from chromalens.vision.color import rgb_to_hex, rgb_to_hsl


def encode_png(rgb: np.ndarray) -> bytes:
    bgr = np.ascontiguousarray(rgb[:, :, ::-1])
    ok, buffer = cv2.imencode(".png", bgr)
    assert ok
    return bytes(buffer.tobytes())


def encode_jpeg(rgb: np.ndarray, quality: int = 95) -> bytes:
    bgr = np.ascontiguousarray(rgb[:, :, ::-1])
    ok, buffer = cv2.imencode(".jpg", bgr, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
    assert ok
    return bytes(buffer.tobytes())


def solid(width: int, height: int, color: tuple[int, int, int]) -> np.ndarray:
    image = np.zeros((height, width, 3), dtype=np.uint8)
    image[:, :] = color
    return image


def test_solid_colors_are_exact() -> None:
    cases = {
        (255, 0, 0): ("#FF0000", (255, 0, 0)),
        (0, 255, 0): ("#00FF00", (0, 255, 0)),
        (0, 0, 255): ("#0000FF", (0, 0, 0 + 255)),
        (255, 255, 255): ("#FFFFFF", (255, 255, 255)),
        (0, 0, 0): ("#000000", (0, 0, 0)),
        (128, 128, 128): ("#808080", (128, 128, 128)),
        (59, 130, 246): ("#3B82F6", (59, 130, 246)),
    }
    for color, (expected_hex, expected_rgb) in cases.items():
        result = analyze_rgb_array(solid(64, 64, color))
        assert result.hex == expected_hex
        assert (result.rgb.r, result.rgb.g, result.rgb.b) == expected_rgb


def test_bgr_rgb_regression() -> None:
    result = analyze_image_bytes(encode_png(solid(32, 32, (59, 130, 246))), "image/png")
    assert result.hex == "#3B82F6"
    assert result.rgb.r == 59 and result.rgb.b == 246


def test_jpeg_tolerances() -> None:
    result = analyze_image_bytes(encode_jpeg(solid(32, 32, (59, 130, 246))), "image/jpeg")
    assert abs(result.rgb.r - 59) <= 4
    assert abs(result.rgb.g - 130) <= 4
    assert abs(result.rgb.b - 246) <= 4


def test_hsl_boundaries() -> None:
    assert rgb_to_hsl(255, 0, 0) == (0, 100, 50)
    assert rgb_to_hsl(0, 0, 0) == (0, 0, 0)
    assert rgb_to_hsl(255, 255, 255) == (0, 0, 100)
    assert rgb_to_hsl(59, 130, 246) == (217, 91, 60)
    assert rgb_to_hex(59, 130, 246) == "#3B82F6"


def test_white_black_and_vivid_remain_valid_with_flags() -> None:
    white = analyze_rgb_array(solid(64, 64, (255, 255, 255)))
    black = analyze_rgb_array(solid(64, 64, (0, 0, 0)))
    vivid = analyze_rgb_array(solid(64, 64, (255, 0, 0)))
    assert white.hex == "#FFFFFF"
    assert "clipped" in white.quality.flags
    assert "glare" in white.quality.flags
    assert black.hex == "#000000"
    assert "too_dark" in black.quality.flags
    assert vivid.hex == "#FF0000"
    assert "too_dark" not in vivid.quality.flags


def test_noisy_patch_stays_near_median() -> None:
    rng = np.random.default_rng(42)
    base = np.full((64, 64, 3), (120, 130, 140), dtype=np.int16)
    noise = rng.integers(-6, 7, size=base.shape)
    image = np.clip(base + noise, 0, 255).astype(np.uint8)
    result = analyze_rgb_array(image)
    assert abs(result.rgb.r - 120) <= 3
    assert abs(result.rgb.g - 130) <= 3
    assert abs(result.rgb.b - 140) <= 3
    assert result.quality.spatial_spread > 0


def test_mixed_color_warning() -> None:
    image = solid(64, 64, (255, 0, 0))
    image[:, 32:] = (0, 0, 255)
    result = analyze_rgb_array(image)
    assert "mixed" in result.quality.flags
    assert result.quality.spatial_spread > 12


def test_glare_warning() -> None:
    image = solid(64, 64, (245, 245, 245))
    result = analyze_rgb_array(image)
    assert "glare" in result.quality.flags


def test_small_sample_flag() -> None:
    result = analyze_rgb_array(solid(2, 2, (10, 20, 30)))
    assert "small_sample" in result.quality.flags
    assert result.quality.sample_pixels == 4


def test_deterministic() -> None:
    image = solid(32, 32, (12, 34, 56))
    image[0, 0] = (200, 100, 50)
    first = analyze_rgb_array(image).model_dump(exclude={"processing_ms"})
    second = analyze_rgb_array(image).model_dump(exclude={"processing_ms"})
    assert first == second


def test_invalid_inputs() -> None:
    import pytest

    from chromalens.vision.decode import ImageInputError

    with pytest.raises(ImageInputError) as empty:
        analyze_image_bytes(b"", "image/png")
    assert empty.value.status_code == 400

    with pytest.raises(ImageInputError) as bad_format:
        analyze_image_bytes(b"GIF89a" + b"\x00" * 20, "image/png")
    assert bad_format.value.status_code == 415

    with pytest.raises(ImageInputError) as bad_type:
        analyze_image_bytes(encode_png(solid(8, 8, (1, 2, 3))), "image/webp")
    assert bad_type.value.status_code == 415

    with pytest.raises(ImageInputError) as malformed:
        analyze_image_bytes(b"\x89PNG\r\n\x1a\n" + b"\x00" * 30, "image/png")
    assert malformed.value.status_code == 422

    with pytest.raises(ImageInputError) as oversized:
        analyze_image_bytes(b"\x89PNG" + b"0" * 300_000, "image/png")
    assert oversized.value.status_code == 413


def test_oversized_dimensions_rejected() -> None:
    import pytest

    from chromalens.vision.decode import ImageInputError

    big = encode_png(solid(300, 300, (10, 20, 30)))
    with pytest.raises(ImageInputError) as exc:
        analyze_image_bytes(big, "image/png")
    assert exc.value.status_code == 422
    assert exc.value.code == "invalid_dimensions"


def test_oversized_payload_rejected() -> None:
    import pytest

    from chromalens.vision.decode import MAX_ENCODED_BYTES, ImageInputError

    with pytest.raises(ImageInputError) as exc:
        analyze_image_bytes(b"\x89PNG" + b"0" * (MAX_ENCODED_BYTES + 1), "image/png")
    assert exc.value.status_code == 413


def test_animated_png_rejected() -> None:
    import struct

    import pytest

    from chromalens.vision.decode import ImageInputError

    png = encode_png(solid(16, 16, (1, 2, 3)))
    ihdr_end = 8 + 4 + 4 + 13 + 4
    actl_data = struct.pack(">II", 2, 0)
    actl_chunk = struct.pack(">I", len(actl_data)) + b"acTL" + actl_data + struct.pack(">I", 0)
    animated = png[:ihdr_end] + actl_chunk + png[ihdr_end:]
    with pytest.raises(ImageInputError) as exc:
        analyze_image_bytes(animated, "image/png")
    assert exc.value.status_code == 415
    assert exc.value.code == "animated_image"
