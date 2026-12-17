"""Dominant color extraction in Lab with deterministic sampling and k-means."""

from __future__ import annotations

import cv2
import numpy as np

from chromalens.vision.color import rgb_to_lab

MAX_K = 5
MIN_K = 3
MAX_PALETTE_SAMPLE_PIXELS = 8192
KMEANS_MAX_ITERATIONS = 15
KMEANS_SEED = 0


def _deterministic_subsample(pixels: np.ndarray) -> np.ndarray:
    count = pixels.shape[0]
    if count <= MAX_PALETTE_SAMPLE_PIXELS:
        return pixels
    indices = np.linspace(0, count - 1, MAX_PALETTE_SAMPLE_PIXELS).astype(np.int64)
    return pixels[indices]


def _unique_palette(pixels: np.ndarray) -> list[tuple[tuple[int, int, int], float]]:
    colors, counts = np.unique(pixels, axis=0, return_counts=True)
    total = float(pixels.shape[0])
    entries = [
        (
            (int(color[0]), int(color[1]), int(color[2])),
            round(float(count) / total * 100.0, 1),
        )
        for color, count in zip(colors, counts, strict=True)
    ]
    entries.sort(key=lambda item: (-item[1], item[0]))
    return entries


def dominant_palette(
    pixels_rgb: np.ndarray, k: int = MIN_K
) -> list[tuple[tuple[int, int, int], float]]:
    """Cluster RGB pixels into up to k dominant colors.

    Uses deterministic evenly spaced subsampling (<= 8192 pixels), Lab k-means
    with fixed-seed k-means++ initialization, per-channel median representatives
    and percentages rounded to 0.1. Returns (RGB, percentage) sorted by percentage.
    """
    if k < MIN_K or k > MAX_K:
        raise ValueError(f"k must be between {MIN_K} and {MAX_K}.")

    pixels = np.asarray(pixels_rgb, dtype=np.uint8).reshape(-1, 3)
    if pixels.shape[0] == 0:
        raise ValueError("At least one pixel is required.")

    sampled = _deterministic_subsample(pixels)
    unique_entries = _unique_palette(sampled)
    if len(unique_entries) <= k:
        return unique_entries

    lab = rgb_to_lab(sampled).reshape(-1, 3)
    rng = np.random.default_rng(KMEANS_SEED)

    centers = [lab[rng.integers(0, lab.shape[0])]]
    for _ in range(1, k):
        distances = np.min(
            np.stack([np.sum((lab - center) ** 2, axis=1) for center in centers], axis=1),
            axis=1,
        )
        total = float(distances.sum())
        if total <= 0.0:
            break
        probabilities = distances / total
        centers.append(lab[int(rng.choice(lab.shape[0], p=probabilities))])

    center_array = np.stack(centers, axis=0)
    labels = np.zeros(lab.shape[0], dtype=np.int64)
    for _ in range(KMEANS_MAX_ITERATIONS):
        distances = np.stack(
            [np.sum((lab - center) ** 2, axis=1) for center in center_array], axis=1
        )
        labels = np.argmin(distances, axis=1)
        new_centers: list[np.ndarray] = []
        for cluster in range(center_array.shape[0]):
            members = lab[labels == cluster]
            if members.shape[0] == 0:
                farthest = int(np.argmax(np.min(distances, axis=1)))
                new_centers.append(lab[farthest])
            else:
                new_centers.append(members.mean(axis=0))
        updated = np.stack(new_centers, axis=0)
        if np.allclose(updated, center_array, atol=1e-4):
            center_array = updated
            break
        center_array = updated

    distances = np.stack([np.sum((lab - center) ** 2, axis=1) for center in center_array], axis=1)
    labels = np.argmin(distances, axis=1)
    total = float(labels.shape[0])
    merged: dict[tuple[int, int, int], float] = {}
    for cluster in range(center_array.shape[0]):
        member_indices = np.where(labels == cluster)[0]
        if member_indices.size == 0:
            continue
        member_rgb = _deterministic_subsample(sampled)[member_indices]
        median_rgb = np.median(member_rgb, axis=0)
        color = (
            int(round(float(median_rgb[0]))),
            int(round(float(median_rgb[1]))),
            int(round(float(median_rgb[2]))),
        )
        percentage = float(member_indices.size) / total * 100.0
        merged[color] = merged.get(color, 0.0) + percentage

    entries = [(color, round(percentage, 1)) for color, percentage in merged.items()]
    entries.sort(key=lambda item: (-item[1], item[0]))
    return entries[:k]


def grabcut_foreground_mask(
    image_rgb: np.ndarray,
    rect_normalized: tuple[float, float, float, float],
) -> np.ndarray:
    """Return a boolean foreground mask using OpenCV GrabCut with a rect seed.

    The rectangle is normalized (x, y, w, h) in [0, 1] relative to the image.
    """
    height, width = image_rgb.shape[0], image_rgb.shape[1]
    rx, ry, rw, rh = rect_normalized
    x0 = int(np.clip(round(rx * width), 0, width - 1))
    y0 = int(np.clip(round(ry * height), 0, height - 1))
    x1 = int(np.clip(round((rx + rw) * width), x0 + 1, width))
    y1 = int(np.clip(round((ry + rh) * height), y0 + 1, height))
    rect_w = x1 - x0
    rect_h = y1 - y0
    if rect_w < 2 or rect_h < 2:
        raise ValueError("Selection rectangle is too small.")

    if x0 <= 0 and y0 <= 0 and x1 >= width and y1 >= height:
        return np.ones((height, width), dtype=bool)

    bgr = np.ascontiguousarray(image_rgb[:, :, ::-1])
    rect = (x0, y0, rect_w, rect_h)
    mask = np.zeros((height, width), dtype=np.uint8)
    bgd_model = np.zeros((1, 65), dtype=np.float64)
    fgd_model = np.zeros((1, 65), dtype=np.float64)
    try:
        cv2.setRNGSeed(0)
        cv2.grabCut(bgr, mask, rect, bgd_model, fgd_model, 5, cv2.GC_INIT_WITH_RECT)
        foreground = (mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD)
    except cv2.error:
        foreground = np.zeros((height, width), dtype=bool)
        foreground[y0:y1, x0:x1] = True

    if not foreground.any():
        fallback = np.zeros((height, width), dtype=bool)
        fallback[y0:y1, x0:x1] = True
        return fallback
    return np.asarray(foreground, dtype=bool)
