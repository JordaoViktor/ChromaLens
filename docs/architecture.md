# Architecture notes

## Scope and decisions

ChromaLens Phase 1 is a single-page Next.js app backed by a stateless FastAPI service. The
browser previews the camera and crops a small centered patch; Python/OpenCV performs the color
analysis. There is no database, login, analytics or frame storage.

Key decisions:

- **HTTP multipart POST, not WebSockets.** 4–6 small samples per second are well within HTTP
  latency (see measured numbers in the README). One request is in flight at a time; ticks are
  dropped while busy. WebSockets remain an optional later step.
- **Same-origin API through a Next.js route handler.** `apps/web/app/api/v1/color/analyze/route.ts`
  proxies the request to `API_ORIGIN` (default `http://127.0.0.1:8000`). Browser code only calls
  `/api/v1/color/analyze`; no `localhost` URL is hardcoded in client code. The proxy enforces a
  320 KiB body cap and a 10 s upstream timeout.
- **Python 3.12+ vision engine is pure and framework-free.** `vision/decode.py`, `vision/color.py`,
  `vision/quality.py` and `vision/analyze.py` have typed inputs and deterministic outputs. The API
  layer only validates transport, bounds concurrency and maps errors.
- **sRGB-like pixel assumption.** Decoded pixels are treated as sRGB-encoded values with D65
  white point for Lab conversion. No ICC color management or camera calibration is performed, and
  no raw-sensor accuracy is claimed.
- **Session-local smoothing in the browser.** The server is stateless. The browser applies an EMA
  (`alpha = 0.35`) over numeric RGB, resets on first sample, on resume/switch and on large
  transitions (RGB Euclidean distance > 90), then derives HEX/RGB/HSL from the same smoothed RGB.
  Temporal stability uses the range over the last 5 raw samples (stable when max channel range
  <= 12).

## Data flow

1. User taps **Enable camera** → `getUserMedia` requests the rear camera (`facingMode: environment`
   ideal, 1280×720 ideal), audio explicitly disabled. Sampling starts only after video metadata has
   nonzero dimensions.
2. Every 200 ms the browser crops a centered square equal to 12% of the smaller video dimension,
   downsamples to at most 128×128, and encodes it as PNG.
3. The PNG is posted to `/api/v1/color/analyze` with an `AbortController` timeout of 4 s.
4. The API inspects the PNG/JPEG header (format, dimensions ≤ 256×256, animated PNG rejection)
   before decoding, enforces a 256 KiB encoded size limit before and while reading, decodes with
   `cv2.imdecode` to BGR, reverses channel order once to RGB, optionally applies a 3×3 median filter
   when both dimensions are at least 16 px, and computes the per-channel median.
5. Quality heuristics are evaluated on the filtered pixels against the rounded median RGB.
6. JSON returns HEX, RGB, HSL, quality flags, spatial spread and monotonic processing time.
7. The browser ignores responses whose session generation changed (stop, switch, freeze, resume,
   new image, unmount), updates the smoothed value and the readout.

## Preview coordinate alignment

The preview uses `object-fit: contain`. `lib/roi.ts` computes the displayed media rectangle inside
its container (`computeContainedRect`) and maps the centered square crop onto that rectangle
(`computeRoiDisplayRect`). The same crop function (`centerSquareCrop`) is used for the canvas
capture, so the on-screen reticle matches the sampled pixels for landscape, portrait and
letterboxed/pillarboxed layouts. Image uploads are normalized for orientation with
`createImageBitmap(..., { imageOrientation: "from-image" })` before preview and sampling.

## API limits and error handling

| Situation | Status | Error code |
| --- | --- | --- |
| Empty upload | 400 | `empty_image` |
| Invalid Content-Length | 400 | `invalid_content_length` |
| Encoded image or request body too large | 413 | `image_too_large` / `request_too_large` |
| Unsupported media type or animated PNG | 415 | `unsupported_media_type` / `animated_image` |
| Decode failure, malformed header, bad dimensions | 422 | `not_an_image` / `invalid_dimensions` |
| Missing multipart field | 422 | `invalid_request` |
| Too many concurrent analyses (4 slots) | 503 | `overloaded` |
| Unexpected internal failure | 500 | `internal_error` |

All errors use `{"error": {"code": "...", "message": "..."}}`. Logs contain only timing, pixel
count, flag count and error category; image bytes and request bodies are never logged. The sync
endpoint runs in FastAPI's threadpool with a bounded semaphore around CPU work. No frame is
persisted, cached or written to disk.

## Phase 2 additions

- **Tap-to-sample**: the preview maps client coordinates into contained-media normalized
  coordinates, the crop is centered on the tapped point (clamped at edges), and the reticle is
  repositioned with the same crop function used for canvas capture. Changing point or mode starts
  a new sampler session.
- **Dominant palette** (`POST /api/v1/color/palette`): the browser sends a bounded 256 px JPEG of
  the full frame. The API validates it with the same decode limits, deterministically subsamples
  at most 8192 pixels, runs fixed-seed k-means++ in CIE L*a*b* (up to 15 iterations), uses
  per-channel median RGB representatives and returns up to 3–5 colors sorted by percentage.
  Fewer unique colors return fewer entries. Identical inputs yield identical palettes.
- **Foreground selection**: a dragged preview rectangle becomes a normalized `rect=x,y,w,h`.
  The API seeds OpenCV GrabCut (`GC_INIT_WITH_RECT`, fixed RNG seed); the palette is computed only
  on mask pixels. Full-frame rectangles and GrabCut failures fall back to the rectangle region.
  The user can clear and redraw the rectangle; no automatic object recognition is claimed.
- **Nearest named color**: `delta_e_2000` (Sharma et al., kL=kC=kH=1) compares Lab (D65, sRGB)
  against a curated local CSS named-color subset (40+ names). It is an approximate label.
- **Gray reference**: stored in localStorage (`chromalens.gray-reference.v1`) as color values
  only. Channel scales are `mean(reference) / channel`, clamped to 0.25–4 and ignored when any
  reference channel is below 8. This is heuristic white balance, not a device profile.
- **Pinned comparison**: the browser computes the same CIEDE2000 formula on the pinned and live
  RGB values (both implementations are tested against Sharma reference vectors).

## Phase 3 additions

- **On-device mode**: `lib/on-device.ts` mirrors the Python vision pipeline exactly for ROI
  patches (3×3 median filter for patches ≥ 16 px, per-channel median with half-even rounding,
  HSL, Lab quality flags/spatial spread, delta E 2000 nearest named color from the mirrored CSS
  subset). `tests/parity/roi-cases.json` holds 11 golden cases (solid colors, glare, mixed split,
  small sample, deterministic noise) verified by both `apps/api/tests/test_parity.py` and
  `apps/web/tests/on-device.test.ts`. The browser decodes the captured ROI blob with
  `createImageBitmap` + Canvas and never calls the API; dominant palette and GrabCut remain Local
  API features. The engine toggle resets the sampler session.
- **WebSocket stream** (`WS /api/v1/color/stream`): optional transport for binary PNG/JPEG ROI
  frames. Browser origins are validated before accept (default allows localhost/127.0.0.1 HTTP(S);
  `CHROMALENS_ALLOWED_ORIGINS` overrides with an exact allowlist). Invalid origins close with 1008.
  Frames larger than 256 KiB are rejected without closing; malformed payloads and overload return
  safe error JSON. Processing runs sequentially in the threadpool behind the same 4-slot
  semaphore, so one frame is in flight per connection and overload is surfaced as backpressure
  rather than queueing unbounded work. Text `{"type":"ping"}` returns `{"type":"pong"}`.
  Disconnects break the receive loop and release slots. Logs include frame counts and timing only
  (no bytes). The web UI retains HTTP because measured local latency (~3–5 ms analyze p95) does not
  justify switching transports.

## Quality heuristics

Defined in `apps/api/src/chromalens/vision/quality.py`:

- `too_dark`: median Rec. 709 luma ≤ 0.08 or more than 50% of pixels have luma ≤ 8/255.
- `clipped`: more than 25% of pixels have any channel ≥ 248.
- `glare`: more than 30% of pixels have luma ≥ 0.85 and HSV-style saturation ≤ 0.15.
- `mixed`: median CIE76 ΔE from the median color > 12 or the 90th percentile > 25.
- `small_sample`: fewer than 16 pixels.

`spatial_spread` is the median CIE76 ΔE (D65, sRGB) between each pixel and the patch median Lab
color. These flags are heuristic warnings and do not reject valid white, black or vivid readings.

## Frontend resource handling

- Camera tracks are stopped before switching cameras, on stop and on unmount; late stream
  acquisitions are released if the session changed. Track `ended` events surface a disconnect error.
- Permission prompts happen only after the user action; denial maps to a recovery message and is
  never re-prompted automatically.
- Sampling aborts in-flight requests when the tab is hidden and resumes when visible. The last
  valid reading is kept and labeled stale on errors.
- Saved colors are persisted in `localStorage` under `chromalens.saved-colors.v1` as color values
  only (HEX, RGB, HSL, timestamp; max 24, deduplicated by HEX). No image data is stored. Entries
  are validated on load, deletions/clear update storage immediately, and exports produce JSON,
  CSS custom properties or a client-rendered 1200 px palette PNG.
- PWA: `app/manifest.ts` exposes the web manifest, `public/icons/` holds 192/512/maskable/apple
  icons, and `public/sw.js` caches the shell (`/`), manifest/icons and hashed `/_next/static/*`
  assets. Fetch handling skips all non-GET requests, cross-origin requests and `/api/*`; analysis
  responses and user photos are never cached. The service worker registers only in production and
  degrades silently if unavailable.
