# Accuracy and quality notes

ChromaLens estimates the apparent color of the camera pixels inside the center square. It is not
a certified measurement of the physical material and not a replacement for a spectrophotometer.

## What the number means

- Pixels are assumed to be sRGB-like encoded values. No color management, illuminant estimation or
  camera profiling is applied.
- The estimate is the per-channel median of the ROI after an optional 3×3 median filter on patches
  at least 16 px wide. Median is robust to noise and outliers but assumes a mostly uniform surface;
  it is not a segmentation or dominant-color algorithm.
- HL S is derived from the same rounded final RGB using `colorsys.rgb_to_hls` (hue in degrees,
  saturation and lightness as percentages). Achromatic hue is 0 by convention.

## Quality indicators

The API returns heuristic flags (`too_dark`, `clipped`, `glare`, `mixed`, `small_sample`) and
`spatial_spread` (median CIE76 ΔE from the median color; 0 for a uniform patch). The browser adds
a temporal indicator over the last 5 raw samples (`stable`, `unstable`, `unknown`). Even a stable,
uniform sample can differ from the physical surface because of lighting, automatic white balance,
exposure, reflections and device processing.

## Practical tips

- Use diffuse neutral lighting; avoid flash, glare, deep shadows and mixed color temperatures.
- Keep the surface inside the center reticle and avoid edges, texture boundaries or mixed objects.
- Keep the same angle and distance between readings.
- A neutral gray reference could improve white balance later, but would not fully calibrate a
  camera. Calibration charts, D65 assumptions and Delta E comparisons are Phase 2 work.

## Tests versus reality

Synthetic patches verify software correctness (channel order, rounding, HSL conversion, flags,
determinism). They do not validate physical camera accuracy. Real-device checks (iOS Safari,
Android Chrome) remain a manual checklist in the README.
