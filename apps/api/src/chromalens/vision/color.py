from __future__ import annotations

import colorsys

import numpy as np


def round_rgb(values: tuple[float, float, float] | np.ndarray) -> tuple[int, int, int]:
    """Clamp and round floating channel values to 0-255 integers."""
    clamped = np.clip(np.round(values), 0, 255).astype(int)
    return int(clamped[0]), int(clamped[1]), int(clamped[2])


def rgb_to_hex(r: int, g: int, b: int) -> str:
    """Encode uppercase #RRGGBB from integer channels."""
    return f"#{r:02X}{g:02X}{b:02X}"


def rgb_to_hsl(r: int, g: int, b: int) -> tuple[int, int, int]:
    """Convert integer RGB to HSL with hue degrees 0-359 and S/L percentages.

    RGB is treated as an sRGB-like encoded value. Achromatic hues are 0 by
    convention (colorsys returns 0.0).
    """
    h, lightness, s = colorsys.rgb_to_hls(r / 255.0, g / 255.0, b / 255.0)
    hue = int(round(h * 360)) % 360
    sat = int(round(s * 100))
    light = int(round(lightness * 100))
    return hue, sat, light


def bgr_to_rgb(image_bgr: np.ndarray) -> np.ndarray:
    """Reverse OpenCV BGR channel order exactly once."""
    return image_bgr[:, :, ::-1]


_LINEAR_LUT = np.array(
    [
        (c / 255.0) / 12.92 if c / 255.0 <= 0.04045 else ((c / 255.0 + 0.055) / 1.055) ** 2.4
        for c in range(256)
    ],
    dtype=np.float64,
)

_RGB_TO_XYZ = np.array(
    [
        [0.4124564, 0.3575761, 0.1804375],
        [0.2126729, 0.7151522, 0.0721750],
        [0.0193339, 0.1191920, 0.9503041],
    ],
    dtype=np.float64,
)

_WHITE_D65 = np.array([0.95047, 1.0, 1.08883], dtype=np.float64)


def rgb_to_lab(rgb: np.ndarray) -> np.ndarray:
    """Convert an (..., 3) uint8 sRGB array to CIE L*a*b* (D65, 2 degree).

    Uses standard IEC 61966-2-1 transfer decoding and D65 reference white.
    Input must already be RGB order.
    """
    linear = _LINEAR_LUT[np.asarray(rgb, dtype=np.uint8)]
    xyz = linear @ _RGB_TO_XYZ.T
    xyz = xyz / _WHITE_D65

    epsilon = 216 / 24389
    kappa = 24389 / 27
    f = np.where(xyz > epsilon, np.cbrt(xyz), (kappa * xyz + 16) / 116)
    x, y, z = f[..., 0], f[..., 1], f[..., 2]
    return np.stack([116 * y - 16, 500 * (x - y), 200 * (y - z)], axis=-1)


def delta_e76(lab_a: np.ndarray, lab_b: np.ndarray) -> np.ndarray:
    """CIE76 color difference: Euclidean distance in L*a*b*."""
    diff = lab_a - lab_b
    return np.sqrt(np.sum(diff * diff, axis=-1))


def relative_luminance_luma(rgb: np.ndarray) -> np.ndarray:
    """Rec. 709 luma from sRGB-encoded values, normalized to [0, 1]."""
    arr = np.asarray(rgb, dtype=np.float64)
    return (0.2126 * arr[..., 0] + 0.7152 * arr[..., 1] + 0.0722 * arr[..., 2]) / 255.0
