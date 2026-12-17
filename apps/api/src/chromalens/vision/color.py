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


def hex_to_rgb(hex_value: str) -> tuple[int, int, int]:
    """Parse #RRGGBB into integer channels."""
    value = hex_value.lstrip("#")
    return int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16)


def delta_e_2000(
    lab1: np.ndarray | tuple[float, float, float], lab2: np.ndarray | tuple[float, float, float]
) -> float:
    """CIEDE2000 color difference between two CIE L*a*b* colors.

    Implements the Sharma et al. (2005) formulation with kL = kC = kH = 1.
    """
    l1, a1, b1 = (float(v) for v in lab1)
    l2, a2, b2 = (float(v) for v in lab2)

    c1 = float(np.hypot(a1, b1))
    c2 = float(np.hypot(a2, b2))
    c_bar = (c1 + c2) / 2.0
    c_bar7 = c_bar**7
    g = 0.5 * (1.0 - float(np.sqrt(c_bar7 / (c_bar7 + 25.0**7))))

    a1p = (1.0 + g) * a1
    a2p = (1.0 + g) * a2
    c1p = float(np.hypot(a1p, b1))
    c2p = float(np.hypot(a2p, b2))

    def hue_angle(b_value: float, a_value: float) -> float:
        if b_value == 0.0 and a_value == 0.0:
            return 0.0
        return float(np.degrees(np.arctan2(b_value, a_value))) % 360.0

    h1p = hue_angle(b1, a1p)
    h2p = hue_angle(b2, a2p)

    d_lp = l2 - l1
    d_cp = c2p - c1p

    if c1p * c2p == 0.0:
        d_hp = 0.0
    else:
        delta = h2p - h1p
        if abs(delta) <= 180.0:
            d_hp = delta
        elif delta > 180.0:
            d_hp = delta - 360.0
        else:
            d_hp = delta + 360.0

    d_big_hp = 2.0 * float(np.sqrt(c1p * c2p)) * float(np.sin(np.radians(d_hp / 2.0)))

    l_bar = (l1 + l2) / 2.0
    c_bar_p = (c1p + c2p) / 2.0

    if c1p * c2p == 0.0:
        h_bar_p = h1p + h2p
    elif abs(h1p - h2p) <= 180.0:
        h_bar_p = (h1p + h2p) / 2.0
    elif h1p + h2p < 360.0:
        h_bar_p = (h1p + h2p + 360.0) / 2.0
    else:
        h_bar_p = (h1p + h2p - 360.0) / 2.0

    t = (
        1.0
        - 0.17 * float(np.cos(np.radians(h_bar_p - 30.0)))
        + 0.24 * float(np.cos(np.radians(2.0 * h_bar_p)))
        + 0.32 * float(np.cos(np.radians(3.0 * h_bar_p + 6.0)))
        - 0.20 * float(np.cos(np.radians(4.0 * h_bar_p - 63.0)))
    )
    delta_theta = 30.0 * float(np.exp(-(((h_bar_p - 275.0) / 25.0) ** 2)))
    c_bar_p7 = c_bar_p**7
    r_c = 2.0 * float(np.sqrt(c_bar_p7 / (c_bar_p7 + 25.0**7)))
    s_l = 1.0 + (0.015 * (l_bar - 50.0) ** 2) / float(np.sqrt(20.0 + (l_bar - 50.0) ** 2))
    s_c = 1.0 + 0.045 * c_bar_p
    s_h = 1.0 + 0.015 * c_bar_p * t
    r_t = -float(np.sin(np.radians(2.0 * delta_theta))) * r_c

    term_l = d_lp / s_l
    term_c = d_cp / s_c
    term_h = d_big_hp / s_h
    return float(np.sqrt(term_l**2 + term_c**2 + term_h**2 + r_t * term_c * term_h))


def rgb_to_lab_single(rgb: tuple[int, int, int]) -> np.ndarray:
    array = np.array(rgb, dtype=np.uint8).reshape(1, 1, 3)
    return rgb_to_lab(array).reshape(3)


def nearest_named_color(rgb: tuple[int, int, int]) -> tuple[str, str, float]:
    """Return (name, hex, delta_e_2000) for the closest local named color."""
    from chromalens.vision.named_colors import NAMED_COLORS

    target = rgb_to_lab_single(rgb)
    best_name = "gray"
    best_hex = NAMED_COLORS[best_name]
    best_delta = float("inf")
    for name, hex_value in NAMED_COLORS.items():
        candidate = rgb_to_lab_single(hex_to_rgb(hex_value))
        delta = delta_e_2000(target, candidate)
        if delta < best_delta:
            best_delta = delta
            best_name = name
            best_hex = hex_value
    return best_name, best_hex, round(best_delta, 2)
