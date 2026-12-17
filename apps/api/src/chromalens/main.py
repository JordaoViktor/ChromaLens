from __future__ import annotations

import logging
import threading
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import FastAPI, File, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from chromalens import __version__
from chromalens.schemas import AnalyzeResponse, ErrorBody, ErrorResponse
from chromalens.vision.analyze import analyze_image_bytes
from chromalens.vision.decode import MAX_ENCODED_BYTES, ImageInputError

logger = logging.getLogger("chromalens")

MAX_BODY_BYTES = MAX_ENCODED_BYTES + 64 * 1024
MAX_CONCURRENT_ANALYSES = 4
_analysis_slots = threading.BoundedSemaphore(MAX_CONCURRENT_ANALYSES)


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
