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
preview with a reticle aligned to the actual sampled pixels, 5 samples/s ROI sampling, EMA
smoothing with reset on large color transitions, quality heuristics (stable/mixed/too dark/
clipped/glare/small sample), freeze/resume, copy HEX with fallback, image upload fallback,
saved local palette (localStorage, copy/remove/clear, export JSON/CSS variables), dark glass UI,
stateless FastAPI endpoint with strict validation and bounded concurrency, Docker Compose,
CI, unit/integration/E2E tests and local HTTPS setup documentation for iPhones.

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
2. Every 200 ms it crops a centered square (12% of the smaller video dimension), downsamples to
   at most 128×128 and encodes PNG — one request in flight, ticks dropped while busy.
3. FastAPI validates format/dimensions/size, decodes with OpenCV, computes the robust median
   color and heuristic quality flags, and returns HEX/RGB/HSL + `spatial_spread` (median CIE76 ΔE).
4. The browser smooths numeric RGB locally (EMA `alpha = 0.35`), derives all display formats
   consistently and ignores stale responses via session generation + `AbortController`.

The API is fully stateless and never stores frames. Pixels are treated as sRGB-like encoded values
with D65 white point for Lab; no camera calibration is claimed.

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
  "processing_ms": 2.05
}
```

Errors use safe JSON (`400/413/415/422/503`): `{"error":{"code":"...","message":"..."}}`.
Limits, flags, concurrency and logging rules are documented in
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

- Backend **24 pytest tests passed**; Ruff and mypy strict clean.
- Frontend **46 Vitest tests passed** (8 files); ESLint, tsc and Next.js build clean.
- Playwright **8 E2E tests passed** (desktop + mobile Chromium, fake camera flow, synthetic
  image upload fallback and saved palette persistence/export).
- Docker images built and containers smoke-tested on an isolated network: API healthy, web
  `GET /` 200, proxied analyze returned `#3B82F6`.
- Local HTTP performance with a synthetic 128×128 PNG (40 samples, excludes camera capture and
  browser encoding): direct API **p50 2.05 ms / p95 2.48 ms**; through Next.js proxy
  **p50 3.34 ms / p95 4.50 ms** — within the 250 ms p95 target for the HTTP path.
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
- [ ] Phase 2 — Dominant palette: k-means/deterministic clustering in Lab, 3–5 swatches with
      pixel percentages (separate from the center-patch reading)
- [ ] Phase 2 — Tap-to-sample: select an arbitrary point on the preview with correct mapping
- [ ] Phase 2 — Reference calibration and Delta E 2000 comparison (D65, gray-reference mode)
- [ ] Phase 2 — Foreground selection (OpenCV GrabCut) with manual override and masked palette
- [ ] Phase 3 — PWA shell (static assets only; camera still subject to platform permissions)
- [ ] Phase 3 — Optional fully on-device OpenCV.js/WASM mode with parity tests
- [ ] Phase 3 — FastAPI WebSocket stream if measured HTTP limitations justify it
- [ ] Phase 3 — Palette PNG export (JSON and CSS exports are already implemented)

## Privacy and cost

Cropped samples are sent only to the analysis service running on your own computer; frames are
never stored and no external analytics, cloud inference or paid services are used. The HEX value
is an estimate from camera pixels — not a certified measurement of the physical material.
Lighting, white balance, exposure, reflections and device processing change the result. Never
commit TLS private keys or private photos.

## License

Released under the [MIT License](LICENSE). Third-party dependencies retain their respective
licenses.

## Author

[Jordão Victor Pinheiro](https://github.com/JordaoViktor) — Software Engineer.
