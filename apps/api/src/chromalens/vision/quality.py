from __future__ import annotations

import numpy as np

from chromalens.vision.color import delta_e76, relative_luminance_luma, rgb_to_lab

# Heuristic thresholds. These are quality hints, not calibrated accuracy claims.
DARK_LUMA_THRESHOLD = 0.08
NEAR_BLACK_LEVEL = 8
DARK_FRACTION_THRESHOLD = 0.5

CLIP_LEVEL = 248
CLIP_FRACTION_THRESHOLD = 0.25

GLARE_LUMA_THRESHOLD = 0.85
GLARE_SATURATION_MAX = 0.15
GLARE_FRACTION_THRESHOLD = 0.3

MIXED_MEDIAN_DELTA_E = 12.0
MIXED_P90_DELTA_E = 25.0

SMALL_SAMPLE_PIXELS = 16


def evaluate_quality(rgb: np.ndarray, median_rgb: np.ndarray) -> tuple[list[str], float]:
    """Return heuristic flags and spatial spread for an RGB patch.

    `rgb` is an (N, 3) uint8 array. Spread is the median CIE76 Delta E between
    each pixel and the patch's median color in Lab (D65, sRGB).
    """
    pixels = np.asarray(rgb, dtype=np.uint8).reshape(-1, 3)
    flags: list[str] = []

    if pixels.shape[0] < SMALL_SAMPLE_PIXELS:
        flags.append("small_sample")

    luma = relative_luminance_luma(pixels)
    dark_fraction = float(np.mean(luma <= NEAR_BLACK_LEVEL / 255.0))
    median_luma = float(np.median(luma))
    if median_luma <= DARK_LUMA_THRESHOLD or dark_fraction > DARK_FRACTION_THRESHOLD:
        flags.append("too_dark")

    clipped_channels = np.any(pixels >= CLIP_LEVEL, axis=1)
    clipped_fraction = float(np.mean(clipped_channels))
    if clipped_fraction > CLIP_FRACTION_THRESHOLD:
        flags.append("clipped")

    channel_max = pixels.max(axis=1).astype(np.float64) / 255.0
    channel_min = pixels.min(axis=1).astype(np.float64) / 255.0
    saturation = np.where(
        channel_max > 0, (channel_max - channel_min) / np.maximum(channel_max, 1e-6), 0.0
    )
    glare_pixels = (luma >= GLARE_LUMA_THRESHOLD) & (saturation <= GLARE_SATURATION_MAX)
    if float(np.mean(glare_pixels)) > GLARE_FRACTION_THRESHOLD:
        flags.append("glare")

    lab = rgb_to_lab(pixels)
    median_lab = rgb_to_lab(np.asarray(median_rgb, dtype=np.uint8).reshape(1, 3))
    distances = delta_e76(lab, median_lab)
    spatial_spread = float(np.median(distances))
    p90 = float(np.percentile(distances, 90))
    if spatial_spread > MIXED_MEDIAN_DELTA_E or p90 > MIXED_P90_DELTA_E:
        flags.append("mixed")

    return flags, round(spatial_spread, 2)
