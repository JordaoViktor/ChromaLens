# ChromaLens

**Local-first real-time camera color picker, powered by Python and OpenCV.**

![Status](https://img.shields.io/badge/status-local%20MVP-green)
![Python](https://img.shields.io/badge/Python-FastAPI-3776AB?logo=python&logoColor=white)
![OpenCV](https://img.shields.io/badge/Vision-OpenCV-5C3EE8?logo=opencv&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-TypeScript-000000?logo=nextdotjs)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)
![CI](https://img.shields.io/badge/CI-GitHub%20Actions-green)
![License](https://img.shields.io/badge/license-MIT-blue)

## Overview

ChromaLens reads the apparent color of a physical object through a phone camera or desktop
webcam and returns a live **HEX**, **RGB**, **HSL** and color swatch. Point the surface at the
centered reticle, freeze or copy the reading, and resume sampling when ready. Python and OpenCV
analyze a small center patch; Next.js provides the single-page interface. No paid API, cloud
service, account, database or AI model is required.

Implemented: explicit camera permission flow with rear-camera preference and switching, live
preview with a reticle aligned to the actual sampled pixels, **tap-to-sample** with correct
coordinate mapping, 5 samples/s ROI sampling, EMA smoothing with reset on large color transitions,
quality heuristics (stable/mixed/too dark/clipped/glare/small sample), freeze/resume, copy HEX
with fallback, image upload fallback, **dominant palette** (deterministic Lab k-means, 3–5 colors
with percentages), **GrabCut foreground selection** from a drag rectangle, **gray-reference white
balance**, **CIEDE2000 pinned comparison**, nearest local named color, saved local palette
(localStorage, copy/remove/clear, export JSON/CSS variables/PNG), installable **PWA shell**
(manifest, icons, static-asset service worker), **fully on-device analysis mode** (browser-native
median/Lab estimator with parity tests against Python), optional **WebSocket stream** endpoint,
dark glass UI, stateless FastAPI
endpoints with strict validation and bounded concurrency, Docker Compose, CI,
unit/integration/E2E tests and local HTTPS setup documentation for iPhones.

## Screenshots

| Desktop | Mobile |
| --- | --- |
| ![Desktop](docs/screenshots/desktop.png) | ![Mobile](docs/screenshots/mobile.png) |

## Quick start (local, no paid services)

Prerequisites: Docker, **or** `uv`, pnpm and Node.js 22+ with Python 3.12+. No accounts or
credentials are required.

**Docker Compose:**

```bash
docker compose up --build
# open http://localhost:3000
```

Only the web app is published (port 3000); the API stays internal on the Compose network and
is reached through the same-origin `/api/v1/color/analyze` proxy route in Next.js.

**Native development:**

```bash
make install    # uv sync (apps/api) + pnpm install (apps/web)
make dev        # API on 127.0.0.1:8000 + Next.js on http://localhost:3000
```

If port 3000 is already in use: `make dev WEB_PORT=3001`. Configuration lives in `.env.example`
(`API_ORIGIN`, server-side, default `http://127.0.0.1:8000`; `WEB_PORT`, default `3000`).
Browser code never hardcodes the API host.

## How it works

1. The browser asks for the camera only after **Enable camera** is tapped
   (`facingMode: environment` ideal, audio disabled) and waits for nonzero video dimensions.
2. Every 200 ms it crops a 12% square at the center reticle — or at the tapped point in
   **Tap to sample** mode — downsamples to at most 128×128 and encodes PNG. One request is in
   flight at a time; ticks are dropped while busy.
3. FastAPI validates format/dimensions/size, decodes with OpenCV, computes the robust median
   color, heuristic quality flags and nearest local named color, and returns HEX/RGB/HSL +
   `spatial_spread` (median CIE76 ΔE).
4. The browser smooths numeric RGB locally (EMA `alpha = 0.35`), derives all display formats
   consistently and ignores stale responses via session generation + `AbortController`.
5. **Dominant palette** sends a bounded 256 px JPEG of the whole frame to
   `POST /api/v1/color/palette`; deterministic Lab k-means returns up to k=3–5 swatches with pixel
   percentages. A dragged preview rectangle enables OpenCV GrabCut so only masked pixels are
   clustered.
6. **Gray reference** neutralizes color cast by scaling channels so the sampled reference maps to
   its own mean grey (heuristic white balance, not a calibrated profile). **Pinned comparison**
   computes CIEDE2000 in the browser; the API uses the same formula for the nearest named color.

The API is fully stateless and never stores frames. Pixels are treated as sRGB-like encoded values
with D65 white point for Lab; no camera calibration is claimed.

**PWA & exports:** `app/manifest.ts`, `public/sw.js` and local icons make the app installable
(including iOS Add to Home Screen over HTTPS). The service worker caches only the app shell, icons
and `/_next/static/*` assets — never `/api` requests, frames or photos. Saved palettes can be
exported as JSON, CSS custom properties or a rendered `chromalens-palette.png` image.

**On-device mode:** switch the Engine toggle to **On-device** to analyze ROI frames entirely in the
browser. It mirrors the Python pipeline (3×3 median filter, per-channel median, HSL, Lab quality
flags/spatial spread, nearest named color) and is covered by shared golden parity fixtures
(`tests/parity/roi-cases.json`) checked by both pytest and Vitest. It works offline once the app
shell is loaded; dominant palette and GrabCut stay on the Local API engine.

**WebSocket (optional):** `WS /api/v1/color/stream` accepts binary PNG/JPEG ROI frames, returns the
same JSON result schema, validates origins, enforces the 256 KiB frame limit and processes
sequentially (one frame in flight; overload returns an error without dropping the connection).
The UI keeps HTTP by default because measured latency is already far below the 250 ms target; the
stream is available for clients that want it (tests: `cd apps/api && uv run pytest tests/test_phase3_ws.py`).

## API

`GET /healthz` → `{"status":"ok"}`

`POST /api/v1/color/analyze` — multipart field `image` (PNG/JPEG, ≤ 256 KiB, ≤ 256×256 px,
animated PNG rejected):

```bash
curl -s -F "image=@tests/e2e/fixtures/blue-roi.png;type=image/png" \
  http://127.0.0.1:8000/api/v1/color/analyze
```

```json
{
  "hex": "#3B82F6",
  "rgb": { "r": 59, "g": 130, "b": 246 },
  "hsl": { "h": 217, "s": 91, "l": 60 },
  "quality": { "flags": [], "sample_pixels": 144, "spatial_spread": 0.0 },
  "nearest_named_color": { "name": "dodgerblue", "hex": "#1E90FF", "delta_e_2000": 5.69 },
  "processing_ms": 2.87
}
```

`POST /api/v1/color/palette` — multipart field `image` (PNG/JPEG frame, ≤ 256 KiB, ≤ 256×256 px)
plus optional `k` (3–5, default 3), `foreground=true` and normalized `rect=x,y,w,h`:

```bash
curl -s -F "image=@tests/e2e/fixtures/three-bands.png;type=image/png" \
  -F "k=3" http://127.0.0.1:8000/api/v1/color/palette
```

Returns `colors` (HEX/RGB/HSL, percentage, nearest named color), `sample_pixels`,
`used_foreground_mask`, `foreground_pixels` and `processing_ms`. Named colors are a small curated
local CSS subset for approximate naming — not Pantone or paint equivalents.

`WS /api/v1/color/stream` — origin-checked binary frame stream. Send PNG/JPEG bytes to receive
an `AnalyzeResponse` JSON; send `{"type":"ping"}` to receive `{"type":"pong"}`; errors arrive as
`{"error":{"code":"...","message":"..."}}`. Allowed browser origins default to localhost/127.0.0.1;
set `CHROMALENS_ALLOWED_ORIGINS` (comma-separated) for LAN HTTPS origins.

Errors use safe JSON (`400/413/415/422/503`): `{"error":{"code":"...","message":"..."}}`.
Limits, flags, concurrency, GrabCut and logging rules are documented in
[`docs/architecture.md`](docs/architecture.md).

## Quality and verification

```bash
make lint        # Ruff + ESLint
make typecheck   # mypy strict + tsc
make test        # pytest + Vitest
make e2e         # builds web, starts API + web with fake camera, runs Playwright
make check       # lint + typecheck + test + web build
```

Verified locally (Apple M4 Pro, macOS 27.2.1):

- Backend **55 pytest tests passed** (including shared Python/JS parity fixtures and WebSocket
  protocol/origin/size/overload tests); Ruff and mypy strict clean.
- Frontend **81 Vitest tests passed** (11 files, including 11 golden on-device parity cases);
  ESLint, tsc and Next.js build clean.
- Playwright **18 E2E tests passed** (desktop + mobile Chromium): fake camera flow, image upload,
  saved palette persistence + JSON/CSS/PNG export, tap-to-sample mapping + pinned ΔE, dominant
  palette + GrabCut foreground selection, gray-reference calibration, PWA manifest/service worker
  static-asset caching and offline on-device analysis with zero API requests.
- Docker images built and containers smoke-tested on an isolated network: API healthy, web
  `GET /` 200, proxied analyze returned `#3B82F6`.
- Local HTTP performance on loopback (excludes camera capture and browser encoding):
  analyze with a synthetic 128×128 PNG (40 samples) — direct API **p50 2.87 ms / p95 3.09 ms**,
  through Next.js proxy **p50 4.30 ms / p95 5.36 ms**; palette with a 180×90 JPEG, k=3
  (25 samples) — direct **p50 8.07 ms / p95 8.21 ms**, through proxy **p50 9.26 ms / p95 9.70 ms**.
  Both are well within the 250 ms p95 target for the HTTP path.
- More docs: [`docs/architecture.md`](docs/architecture.md),
  [`docs/accuracy.md`](docs/accuracy.md),
  [`docs/mobile-https.md`](docs/mobile-https.md).

Not verified in this environment: physical iOS Safari / Android Chrome devices and LAN HTTPS
with mkcert (step-by-step instructions are in [`docs/mobile-https.md`](docs/mobile-https.md)).

## Stack and locked versions

| Layer | Technology | Version |
| --- | --- | --- |
| Frontend | Next.js / React / TypeScript | 15.5.4 / 19.1.1 / 5.9.3 |
| UI | Tailwind CSS / Lucide | 3.4.19 / 0.468.0 |
| API | FastAPI / Uvicorn / Pydantic | 0.115.14 / 0.32.1 / 2.14.4 |
| Vision | opencv-python-headless / NumPy | 4.14.0.94 / 2.5.5 |
| Tooling | uv / pnpm / Node | 0.13.16 / 10 / 22+ |
| Tests | pytest / Vitest / Playwright | 8.4.2 / 3.2.7 / 1.66.0 |

Lockfiles `apps/api/uv.lock` and `apps/web/pnpm-lock.yaml` are committed.

## Real-device checklist (manual)

1. Open the app on **iOS Safari** / **Android Chrome** over trusted LAN HTTPS (`docs/mobile-https.md`).
2. Enable the camera, prefer the rear camera, confirm the reticle matches the sampled patch.
3. Confirm live HEX/RGB/HSL, **Freeze color**, **Copy HEX**, **Resume** and **Stop camera**.
4. Compare the same object under daylight vs warm light; move red → blue and confirm fast response.
5. Test denied permission, busy/disconnected camera, rotation, background/resume and upload fallback.

## Roadmap

- [x] Phase 1 — Working local MVP: API + vision engine, camera preview/reticle, live swatch,
      freeze/copy/resume/stop, quality hints, image upload fallback, Docker, CI and docs
- [x] Saved palette — localStorage color-only persistence, copy/remove/clear, export JSON and
      CSS variables, dark glass UI
- [x] Phase 2 — Dominant palette: deterministic Lab k-means, 3–5 swatches with pixel percentages
      (separate from the center-patch reading), nearest local named color
- [x] Phase 2 — Tap-to-sample: select an arbitrary point on the preview with correct mapping
- [x] Phase 2 — Gray-reference white balance and CIEDE2000 pinned comparison (D65)
- [x] Phase 2 — Foreground selection (OpenCV GrabCut from a user rectangle) and masked palette
- [x] Phase 3 — PWA shell: manifest, icons and service worker caching static assets/shell only
      (never frames or `/api`; camera still subject to platform permissions)
- [x] Phase 3 — Palette PNG export (alongside JSON and CSS variable exports)
- [x] Phase 3 — Optional fully on-device browser-native estimator mode (median/Lab pipeline,
      works offline) with shared parity fixtures tested against Python; OpenCV.js/WASM not needed
- [x] Phase 3 — FastAPI WebSocket stream (`/api/v1/color/stream`) with origin validation, size
      limits, sequential backpressure and tests — available optionally; frontend keeps HTTP
      because measurements show no limitation

## Privacy and cost

In Local API mode, cropped samples are sent only to the analysis service running on your own
computer; in On-device mode they never leave the browser. Frames are never stored and no external
analytics, cloud inference or paid services are used. The HEX value
is an estimate from camera pixels — not a certified measurement of the physical material.
Lighting, white balance, exposure, reflections and device processing change the result. Never
commit TLS private keys or private photos.

## License

Released under the [MIT License](LICENSE). Third-party dependencies retain their respective
licenses.

## Author

[Jordão Victor Pinheiro](https://github.com/JordaoViktor) — Software Engineer.
