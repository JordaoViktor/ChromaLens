from __future__ import annotations

import json
import logging
import os
import threading
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated
from urllib.parse import urlparse

from fastapi import FastAPI, File, Form, Request, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from chromalens import __version__
from chromalens.schemas import AnalyzeResponse, ErrorBody, ErrorResponse, PaletteResponse
from chromalens.vision.analyze import analyze_image_bytes
from chromalens.vision.decode import MAX_ENCODED_BYTES, ImageInputError
from chromalens.vision.palette_analyze import analyze_palette_bytes

logger = logging.getLogger("chromalens")

MAX_BODY_BYTES = MAX_ENCODED_BYTES + 64 * 1024
MAX_CONCURRENT_ANALYSES = 4
_analysis_slots = threading.BoundedSemaphore(MAX_CONCURRENT_ANALYSES)


class _OverloadedError(Exception):
    pass


def _allowed_origins() -> set[str]:
    raw = os.environ.get("CHROMALENS_ALLOWED_ORIGINS", "").strip()
    if not raw:
        return set()
    return {origin.strip().rstrip("/") for origin in raw.split(",") if origin.strip()}


def _is_origin_allowed(origin: str | None) -> bool:
    if not origin:
        return False
    configured = _allowed_origins()
    normalized = origin.strip().rstrip("/")
    if configured:
        return normalized in configured
    try:
        parsed = urlparse(normalized)
    except ValueError:
        return False
    return parsed.scheme in {"http", "https"} and parsed.hostname in {
        "localhost",
        "127.0.0.1",
        "::1",
    }


def _analyze_with_slot(data: bytes, content_type: str | None) -> AnalyzeResponse:
    if not _analysis_slots.acquire(blocking=False):
        raise _OverloadedError
    try:
        return analyze_image_bytes(data, content_type)
    finally:
        _analysis_slots.release()


def _error_response(status_code: int, code: str, message: str) -> JSONResponse:
    payload = ErrorResponse(error=ErrorBody(code=code, message=message))
    return JSONResponse(status_code=status_code, content=payload.model_dump())


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    yield


app = FastAPI(title="ChromaLens API", version=__version__, lifespan=lifespan)


@app.middleware("http")
async def limit_request_body(request: Request, call_next):  # type: ignore[no-untyped-def]
    content_length = request.headers.get("content-length")
    if content_length is not None:
        try:
            declared = int(content_length)
        except ValueError:
            return _error_response(400, "invalid_content_length", "Invalid Content-Length header.")
        if declared > MAX_BODY_BYTES:
            return _error_response(413, "request_too_large", "Request body is too large.")
    return await call_next(request)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(_: Request, __: RequestValidationError) -> JSONResponse:
    return _error_response(422, "invalid_request", "Request validation failed.")


def _parse_rect(raw: str) -> tuple[float, float, float, float]:
    parts = [part.strip() for part in raw.split(",")]
    if len(parts) != 4:
        raise ValueError("rect must contain four comma-separated numbers")
    try:
        x, y, width, height = (float(part) for part in parts)
    except ValueError as exc:
        raise ValueError("rect must contain four numbers") from exc
    if not all(0.0 <= value <= 1.0 for value in (x, y, width, height)):
        raise ValueError("rect values must be normalized between 0 and 1")
    if width <= 0.0 or height <= 0.0:
        raise ValueError("rect width and height must be positive")
    if x + width > 1.0001 or y + height > 1.0001:
        raise ValueError("rect must stay inside the image bounds")
    return x, y, min(width, 1.0 - x), min(height, 1.0 - y)


@app.get("/healthz")
def healthz() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/v1/color/analyze", response_model=AnalyzeResponse)
def analyze_color(
    request: Request, image: Annotated[UploadFile, File()]
) -> AnalyzeResponse | JSONResponse:
    start = time.perf_counter()
    if not _analysis_slots.acquire(blocking=False):
        logger.warning("analyze rejected: overload")
        return _error_response(503, "overloaded", "Server is busy, try again shortly.")

    try:
        data = image.file.read(MAX_ENCODED_BYTES + 1)
        if len(data) > MAX_ENCODED_BYTES:
            raise ImageInputError(413, "image_too_large", "Image exceeds the 256 KiB limit.")
        result = analyze_image_bytes(data, image.content_type)
        elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)
        logger.info(
            "analyze status=200 elapsed_ms=%.2f pixels=%d flags=%d",
            elapsed_ms,
            result.quality.sample_pixels,
            len(result.quality.flags),
        )
        return result
    except ImageInputError as exc:
        logger.info("analyze status=%d error=%s", exc.status_code, exc.code)
        return _error_response(exc.status_code, exc.code, exc.message)
    except Exception:
        logger.exception("analyze status=500 error=internal")
        return _error_response(500, "internal_error", "Unexpected analysis error.")
    finally:
        _analysis_slots.release()


@app.post("/api/v1/color/palette", response_model=PaletteResponse)
def analyze_palette(
    request: Request,
    image: Annotated[UploadFile, File()],
    k: Annotated[int, Form()] = 3,
    foreground: Annotated[bool, Form()] = False,
    rect: Annotated[str | None, Form()] = None,
) -> PaletteResponse | JSONResponse:
    if k < 3 or k > 5:
        return _error_response(422, "invalid_k", "k must be between 3 and 5.")
    parsed_rect: tuple[float, float, float, float] | None = None
    if rect is not None and rect.strip():
        try:
            parsed_rect = _parse_rect(rect)
        except ValueError as exc:
            return _error_response(422, "invalid_rect", str(exc))
    if foreground and parsed_rect is None:
        return _error_response(
            422, "invalid_rect", "Foreground analysis requires a selection rectangle."
        )

    start_time = time.perf_counter()
    if not _analysis_slots.acquire(blocking=False):
        logger.warning("palette rejected: overload")
        return _error_response(503, "overloaded", "Server is busy, try again shortly.")

    try:
        data = image.file.read(MAX_ENCODED_BYTES + 1)
        if len(data) > MAX_ENCODED_BYTES:
            raise ImageInputError(413, "image_too_large", "Image exceeds the 256 KiB limit.")
        result = analyze_palette_bytes(
            data,
            image.content_type,
            k=k,
            foreground=foreground,
            rect=parsed_rect,
        )
        elapsed_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
        logger.info(
            "palette status=200 elapsed_ms=%.2f colors=%d foreground=%s sample_pixels=%d",
            elapsed_ms,
            len(result.colors),
            result.used_foreground_mask,
            result.sample_pixels,
        )
        return result
    except ImageInputError as exc:
        logger.info("palette status=%d error=%s", exc.status_code, exc.code)
        return _error_response(exc.status_code, exc.code, exc.message)
    except ValueError as exc:
        logger.info("palette status=422 error=invalid_palette")
        return _error_response(422, "invalid_palette", str(exc))
    except Exception:
        logger.exception("palette status=500 error=internal")
        return _error_response(500, "internal_error", "Unexpected palette error.")
    finally:
        _analysis_slots.release()


@app.websocket("/api/v1/color/stream")
async def color_stream(websocket: WebSocket) -> None:
    origin = websocket.headers.get("origin")
    if not _is_origin_allowed(origin):
        await websocket.close(code=1008)
        return

    await websocket.accept()
    frames = 0
    errors = 0
    logger.info("ws connected")
    try:
        while True:
            message = await websocket.receive()
            if message["type"] == "websocket.disconnect":
                break
            text = message.get("text")
            if text is not None:
                payload = None
                try:
                    payload = json.loads(text)
                except json.JSONDecodeError:
                    payload = None
                if isinstance(payload, dict) and payload.get("type") == "ping":
                    await websocket.send_json({"type": "pong"})
                    continue
                errors += 1
                await websocket.send_json(
                    {
                        "error": {
                            "code": "unsupported_message",
                            "message": "Send binary PNG/JPEG frames or a ping JSON message.",
                        }
                    }
                )
                continue

            data = message.get("bytes")
            if data is None:
                continue
            start = time.perf_counter()
            if len(data) > MAX_ENCODED_BYTES:
                errors += 1
                await websocket.send_json(
                    {
                        "error": {
                            "code": "image_too_large",
                            "message": "Image exceeds the 256 KiB limit.",
                        }
                    }
                )
                continue
            try:
                result = await run_in_threadpool(_analyze_with_slot, data, None)
                await websocket.send_json(result.model_dump())
                frames += 1
                logger.info(
                    "ws frame status=200 elapsed_ms=%.2f pixels=%d",
                    (time.perf_counter() - start) * 1000.0,
                    result.quality.sample_pixels,
                )
            except _OverloadedError:
                errors += 1
                logger.warning("ws frame rejected: overload")
                await websocket.send_json(
                    {
                        "error": {
                            "code": "overloaded",
                            "message": "Server is busy, try again shortly.",
                        }
                    }
                )
            except ImageInputError as exc:
                errors += 1
                logger.info("ws frame status=%d error=%s", exc.status_code, exc.code)
                await websocket.send_json({"error": {"code": exc.code, "message": exc.message}})
            except Exception:
                errors += 1
                logger.exception("ws frame status=500 error=internal")
                await websocket.send_json(
                    {"error": {"code": "internal_error", "message": "Unexpected analysis error."}}
                )
    except WebSocketDisconnect:
        pass
    except RuntimeError:
        pass
    finally:
        logger.info("ws closed frames=%d errors=%d", frames, errors)
