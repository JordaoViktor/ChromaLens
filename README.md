# ChromaLens

Real-time color picker for your camera: point at a surface, read the apparent color inside the
center reticle, and get a live HEX, RGB and HSL value. Python and OpenCV analyze a small ROI;
Next.js provides the single-page interface. Local-first, no login, no database, no paid services.

![Desktop screenshot](docs/screenshots/desktop.png)
![Mobile screenshot](docs/screenshots/mobile.png)

## Features (Phase 1 MVP)

- Single responsive page for desktop and mobile; camera preview with a centered square reticle
  aligned to the actual sampled pixels (`object-fit: contain` bounds).
- Explicit **Enable camera** action, rear-camera preference, camera switching when supported, and
  **Stop camera** that releases all tracks.
- Live smoothed HEX, RGB and HSL with color swatch, sample stability, quality heuristic flags
  (`mixed`, `too_dark`, `clipped`, `glare`, `small_sample`) and spatial spread.
- **Freeze color** / **Resume**, **Copy HEX** with feedback and a manual-select fallback.
- Image upload fallback (PNG/JPEG, center sampled) when camera access is unavailable or denied.
- Stateless FastAPI endpoint with strict size/dimension/format validation, bounded concurrency,
  no frame persistence and safe JSON errors.
- Docker Compose, Makefile, GitHub Actions CI, pytest/Vitest/Playwright tests, docs.

## Stack and actual versions

| Layer | Technology | Locked version |
| --- | --- | --- |
| Frontend | Next.js / React / TypeScript | 15.5.4 / 19.1.1 / 5.9.3 |
| UI | Tailwind CSS / Lucide | 3.4.19 / 0.468.0 |
| API | FastAPI / Uvicorn / Pydantic | 0.115.14 / 0.32.1 / 2.14.4 |
| Vision | opencv-python-headless / NumPy | 4.14.0.94 / 2.5.5 |
| Tooling | uv / pnpm / Node | 0.13.16 / 10 / 22+ |
| Tests | pytest / Vitest / Playwright | 8.4.2 / 3.2.7 / 1.66.0 |

Python 3.12+ is required by the API project metadata (the local environment used Python 3.15 for
development; CI uses the runner's Python 3.12 with uv). Lockfiles `apps/api/uv.lock` and
`apps/web/pnpm-lock.yaml` are committed.

## Quick start

### Option A — Docker Compose

```bash
docker compose up --build
# open http://localhost:3000
```

The API is not published to the host; only the web app listens on port 3000 and proxies
`/api/v1/color/analyze` to `http://api:8000` inside the Compose network.

### Option B — Native development

Requirements: `uv`, `pnpm`, Node 22+, Python 3.12+.

```bash
make install    # uv sync (apps/api) + pnpm install (apps/web)
make dev        # API on 127.0.0.1:8000 + Next.js on http://localhost:3000
```

If port 3000 is already in use: `make dev WEB_PORT=3001` (or run `uvicorn` and
`API_ORIGIN=http://127.0.0.1:8000 pnpm dev --port 3001` separately). The API binds to loopback by
default. `API_ORIGIN` is read server-side by the Next.js proxy route; browser code never hardcodes
the API host.

Environment variables are documented in `.env.example`:

- `API_ORIGIN` — server-side FastAPI origin used by the Next route handler (default
  `http://127.0.0.1:8000`; Compose sets `http://api:8000`).
- `WEB_PORT` — port used by `make dev` for Next.js (default `3000`).

No secrets are required.

## Quality checks and tests

```bash
make lint        # ruff check + ruff format --check + eslint
make typecheck   # mypy --strict + tsc --noEmit
make test        # pytest + Vitest
make e2e         # builds web, starts API + web with Chromium fake camera, runs Playwright
make check       # lint + typecheck + test + web build
```

Already run in this workspace:

- `uv run pytest -q` — 24 passed.
- `uv run ruff check .`, `uv run ruff format --check .`, `uv run mypy .` — clean.
- `pnpm lint`, `pnpm typecheck` — clean.
- `pnpm test` — 34 passed (6 files).
- `pnpm build` — succeeded.
- `pnpm test:e2e` — 6 passed (desktop and mobile Chromium viewports, fake camera plus synthetic
  image upload fixture).
- `docker compose build` — built both images; containers smoke-tested on an isolated Docker
  network (`api` healthy; web `GET /` 200; proxied analyze returned `#3B82F6`).

Not verified here: real iOS Safari and Android Chrome on physical devices, and LAN HTTPS with
mkcert (instructions are in `docs/mobile-https.md`).

## API

`GET /healthz` → `{"status":"ok"}`

`POST /api/v1/color/analyze` with multipart field `image` (PNG or JPEG, ≤ 256 KiB encoded,
≤ 256×256 px, no animated PNG):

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

- `spatial_spread` — median CIE76 ΔE (D65, sRGB) between each patch pixel and the median Lab
  color; 0 for a uniform patch. Units are ΔE 1976.
- `processing_ms` — server-side monotonic processing duration.
- Errors use `{"error":{"code":"...","message":"..."}}` with 400/413/415/422/503 as appropriate
  (details in `docs/architecture.md`). The API is stateless and stores no frames.

## Measured performance

Local loopback measurement on an Apple M4 Pro, macOS 27.2.1, using a synthetic 128×128 PNG and
40 requests after 5 warm-up requests (`httpx` client, same host, no camera capture):

| Path | Samples | p50 | p95 |
| --- | --- | --- | --- |
| Direct FastAPI `POST /api/v1/color/analyze` | 40 | 2.05 ms | 2.48 ms |
| Through Next.js `/api` proxy route | 40 | 3.34 ms | 4.50 ms |

The p95 target of 250 ms for the HTTP analysis path is met locally. This measurement excludes
browser camera capture, canvas cropping/PNG encoding, LAN latency and phone rendering; those were
not benchmarked end-to-end. Live sampling is scheduled at 5 samples/s with at most one in flight.

## Docs

- [`docs/architecture.md`](docs/architecture.md) — decisions, data flow, limits, concurrency,
  smoothing, coordinate mapping, quality thresholds.
- [`docs/accuracy.md`](docs/accuracy.md) — what the color estimate means and lighting guidance.
- [`docs/mobile-https.md`](docs/mobile-https.md) — trusted local HTTPS for phone testing with
  mkcert + Caddy, phone CA trust (including iOS full trust), and CA removal.

## Manual real-device checklist

Not performed in this session (no physical iOS/Android hardware available):

1. **ios Safari** and **Android Chrome**: open the LAN HTTPS URL, tap Enable camera, approve the
   prompt, confirm the rear camera is preferred and the reticle matches the sampled patch.
2. Point at a uniform surface; confirm live HEX/RGB/HSL updates and FREEZE/RESUME/COPY/STOP work.
3. Compare the same object under daylight vs warm indoor light and note the difference. Move from
   a red to a blue object and confirm the reading changes promptly without long blending.
4. Deny permission, confirm recovery text and retry; revoke permission mid-session; test camera
   busy/disconnect; rotate portrait/landscape; background and resume the tab; confirm tracks stop
   on Stop camera (camera indicator turns off).
5. Confirm Copy HEX works or falls back to selectable text; confirm image upload fallback works.
6. Test over trusted LAN HTTPS with certificate SAN matching the LAN IP/hostname.
7. Verify quality hints appear for dark, clipped/glare and mixed patches, and that white, black
   and vivid uniform surfaces still produce valid readings.

## Limitations

- Camera RGB is device- and lighting-dependent; HEX is an estimate, not a certified material
  measurement. No color management or calibration is applied in Phase 1.
- This is local-first, not fully on-device: a phone browser sends cropped samples over the trusted
  local network to the computer running FastAPI.
- Phase 2/3 roadmap items (tap-to-sample, dominant palette, Delta E/reference calibration, PWA,
  OpenCV.js/WebAssembly, WebSockets) are intentionally not implemented.

## Repository layout

```text
apps/api/              FastAPI service + pure OpenCV/NumPy vision engine + pytest
apps/web/              Next.js single-page app + /api proxy route + Vitest
docs/                  architecture, accuracy, mobile HTTPS notes, screenshots
tests/e2e/             Playwright desktop/mobile tests + synthetic fixture
.github/workflows/     CI (api, web, e2e)
compose.yaml           Docker Compose (web published, api internal)
Makefile               install/dev/test/lint/typecheck/build/e2e/docker targets
```

## License

MIT — see [LICENSE](LICENSE).
