from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from chromalens.vision.analyze import analyze_rgb_array

PARITY_PATH = Path(__file__).resolve().parents[3] / "tests" / "parity" / "roi-cases.json"


def build_image(spec: dict[str, Any]) -> np.ndarray:
    width, height = spec["width"], spec["height"]
    image = np.zeros((height, width, 3), dtype=np.uint8)
    kind = spec["kind"]
    if kind == "solid":
        image[:, :] = tuple(spec["color"])
    elif kind == "split":
        c0, c1 = spec["colors"]
        image[:, : width // 2] = tuple(c0)
        image[:, width // 2 :] = tuple(c1)
    elif kind == "noise":
        state = spec["seed"] & 0xFFFFFFFF
        amplitude = spec["amplitude"]
        base = spec["base"]
        for y in range(height):
            for x in range(width):
                for channel in range(3):
                    state = (state * 1664525 + 1013904223) & 0xFFFFFFFF
                    delta = (state % (2 * amplitude + 1)) - amplitude
                    image[y, x, channel] = max(0, min(255, base[channel] + delta))
    else:
        raise ValueError(f"Unknown case kind: {kind}")
    return image


def load_cases() -> list[dict[str, Any]]:
    cases: list[dict[str, Any]] = json.loads(PARITY_PATH.read_text())
    return cases


def test_parity_golden_matches_python_engine() -> None:
    cases = load_cases()
    assert len(cases) >= 8
    for case in cases:
        result = analyze_rgb_array(build_image(case["spec"])).model_dump(exclude={"processing_ms"})
        assert result == case["expected"], f"Parity drift in case {case['spec']['name']}"


@pytest.mark.parametrize("case", load_cases(), ids=lambda case: case["spec"]["name"])
def test_parity_golden_schema(case: dict[str, Any]) -> None:
    expected = case["expected"]
    assert expected["hex"].startswith("#")
    assert expected["quality"]["sample_pixels"] == case["spec"]["width"] * case["spec"]["height"]
    assert "nearest_named_color" in expected
