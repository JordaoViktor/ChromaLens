from __future__ import annotations

import time

import numpy as np

from chromalens.schemas import (
    HSL,
    RGB,
    NamedColor,
    PaletteColor,
    PaletteResponse,
)
from chromalens.vision.color import (
    nearest_named_color,
    rgb_to_hex,
    rgb_to_hsl,
)
from chromalens.vision.decode import decode_image
from chromalens.vision.palette import (
    MAX_K,
    MIN_K,
    dominant_palette,
    grabcut_foreground_mask,
)


def _to_palette_color(rgb: tuple[int, int, int], percentage: float) -> PaletteColor:
    r, g, b = rgb
    name, name_hex, delta = nearest_named_color((r, g, b))
    h, s, lightness = rgb_to_hsl(r, g, b)
    return PaletteColor(
        hex=rgb_to_hex(r, g, b),
        rgb=RGB(r=r, g=g, b=b),
        hsl=HSL(h=h, s=s, l=lightness),
        percentage=percentage,
        nearest_named_color=NamedColor(name=name, hex=name_hex, delta_e_2000=delta),
    )


def analyze_palette_pixels(
    image_rgb: np.ndarray,
    *,
    k: int = MIN_K,
    foreground: bool = False,
    rect: tuple[float, float, float, float] | None = None,
    started_at: float | None = None,
) -> PaletteResponse:
    if k < MIN_K or k > MAX_K:
        raise ValueError(f"k must be between {MIN_K} and {MAX_K}.")
    start = time.perf_counter() if started_at is None else started_at

    used_mask = False
    foreground_pixels = 0
    if foreground:
        if rect is None:
            raise ValueError("A selection rectangle is required for foreground analysis.")
        mask = grabcut_foreground_mask(image_rgb, rect)
        selected = image_rgb[mask]
        used_mask = True
        foreground_pixels = int(selected.shape[0])
        pixels = selected
    else:
        pixels = image_rgb.reshape(-1, 3)

    entries = dominant_palette(pixels, k)
    colors = [_to_palette_color(rgb, percentage) for rgb, percentage in entries]
    processing_ms = round((time.perf_counter() - start) * 1000.0, 2)
    return PaletteResponse(
        colors=colors,
        sample_pixels=int(pixels.shape[0]),
        used_foreground_mask=used_mask,
        foreground_pixels=foreground_pixels,
        processing_ms=processing_ms,
    )


def analyze_palette_bytes(
    data: bytes,
    content_type: str | None = None,
    *,
    k: int = MIN_K,
    foreground: bool = False,
    rect: tuple[float, float, float, float] | None = None,
) -> PaletteResponse:
    start = time.perf_counter()
    rgb = decode_image(data, content_type)
    return analyze_palette_pixels(rgb, k=k, foreground=foreground, rect=rect, started_at=start)
