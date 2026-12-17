from __future__ import annotations

import time

import cv2
import numpy as np

from chromalens.schemas import HSL, RGB, AnalyzeResponse, NamedColor, Quality
from chromalens.vision.color import (
    nearest_named_color,
    rgb_to_hex,
    rgb_to_hsl,
    round_rgb,
)
from chromalens.vision.decode import decode_image
from chromalens.vision.quality import evaluate_quality

MEDIAN_FILTER_MIN_DIMENSION = 16


def analyze_rgb_array(image_rgb: np.ndarray, *, started_at: float | None = None) -> AnalyzeResponse:
    """Analyze an RGB uint8 patch deterministically.

    Assumes sRGB-like encoded pixels; no color management is performed.
    """
    start = time.perf_counter() if started_at is None else started_at
    if image_rgb.ndim != 3 or image_rgb.shape[2] != 3:
        raise ValueError("Expected an RGB image with 3 channels.")

    working = image_rgb
    if min(image_rgb.shape[0], image_rgb.shape[1]) >= MEDIAN_FILTER_MIN_DIMENSION:
        working = cv2.medianBlur(np.ascontiguousarray(image_rgb), 3)

    pixels = working.reshape(-1, 3)
    median_rgb = np.median(pixels, axis=0)
    r, g, b = round_rgb(median_rgb)
    h, s, lightness = rgb_to_hsl(r, g, b)

    flags, spread = evaluate_quality(pixels, np.array([r, g, b], dtype=np.uint8))
    name, name_hex, name_delta = nearest_named_color((r, g, b))
    processing_ms = round((time.perf_counter() - start) * 1000.0, 2)

    return AnalyzeResponse(
        hex=rgb_to_hex(r, g, b),
        rgb=RGB(r=r, g=g, b=b),
        hsl=HSL(h=h, s=s, l=lightness),
        quality=Quality(flags=flags, sample_pixels=int(pixels.shape[0]), spatial_spread=spread),
        nearest_named_color=NamedColor(name=name, hex=name_hex, delta_e_2000=name_delta),
        processing_ms=processing_ms,
    )


def analyze_image_bytes(data: bytes, content_type: str | None = None) -> AnalyzeResponse:
    """Decode uploaded bytes and return the color estimate."""
    start = time.perf_counter()
    rgb = decode_image(data, content_type)
    return analyze_rgb_array(rgb, started_at=start)
