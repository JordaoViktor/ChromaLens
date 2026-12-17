"""Bounded image inspection and decoding for small ROI patches."""

from __future__ import annotations

import struct

import cv2
import numpy as np

PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
JPEG_SIGNATURE = b"\xff\xd8\xff"

ALLOWED_CONTENT_TYPES = {"image/png", "image/jpeg", "image/jpg"}

MAX_ENCODED_BYTES = 256 * 1024
MAX_DIMENSION = 256
MIN_DIMENSION = 1


class ImageInputError(Exception):
    def __init__(self, status_code: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


def _inspect_png(data: bytes) -> tuple[int, int]:
    if len(data) < 33:
        raise ImageInputError(422, "not_an_image", "PNG data is truncated.")
    pos = 8
    width = height = 0
    seen_ihdr = False
    while pos + 8 <= len(data):
        length = struct.unpack(">I", data[pos : pos + 4])[0]
        chunk_type = data[pos + 4 : pos + 8]
        chunk_start = pos + 8
        chunk_end = chunk_start + length
        if chunk_end + 4 > len(data):
            raise ImageInputError(422, "not_an_image", "PNG chunk exceeds data bounds.")
        if chunk_type == b"acTL":
            raise ImageInputError(415, "animated_image", "Animated PNG images are not supported.")
        if chunk_type == b"IHDR":
            if length != 13 or chunk_end > len(data):
                raise ImageInputError(422, "not_an_image", "Malformed PNG header.")
            width, height = struct.unpack(">II", data[chunk_start : chunk_start + 8])
            seen_ihdr = True
        if chunk_type == b"IDAT":
            break
        pos = chunk_end + 4
    if not seen_ihdr:
        raise ImageInputError(422, "not_an_image", "PNG has no IHDR chunk.")
    return width, height


def _inspect_jpeg(data: bytes) -> tuple[int, int]:
    if len(data) < 4:
        raise ImageInputError(422, "not_an_image", "JPEG data is truncated.")
    pos = 2
    length = len(data)
    while pos < length:
        if data[pos] != 0xFF:
            raise ImageInputError(422, "not_an_image", "Malformed JPEG marker stream.")
        while pos < length and data[pos] == 0xFF:
            pos += 1
        if pos >= length:
            break
        marker = data[pos]
        pos += 1
        if marker in (0xD8, 0xD9) or 0xD0 <= marker <= 0xD7:
            continue
        if pos + 2 > length:
            break
        segment_length = struct.unpack(">H", data[pos : pos + 2])[0]
        if segment_length < 2 or pos + segment_length > length:
            raise ImageInputError(422, "not_an_image", "Malformed JPEG segment.")
        if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
            if segment_length < 7:
                raise ImageInputError(422, "not_an_image", "Malformed JPEG frame header.")
            height, width = struct.unpack(">HH", data[pos + 3 : pos + 7])
            return width, height
        pos += segment_length
    raise ImageInputError(422, "not_an_image", "JPEG has no frame header.")


def inspect_image(data: bytes, content_type: str | None = None) -> tuple[str, int, int]:
    """Validate format, encoded size and dimensions before decoding."""
    if not data:
        raise ImageInputError(400, "empty_image", "Uploaded image is empty.")
    if len(data) > MAX_ENCODED_BYTES:
        raise ImageInputError(413, "image_too_large", "Image exceeds the 256 KiB limit.")

    normalized_type = (content_type or "").split(";")[0].strip().lower()
    if normalized_type and normalized_type not in ALLOWED_CONTENT_TYPES:
        raise ImageInputError(
            415, "unsupported_media_type", "Only PNG and JPEG images are supported."
        )

    if data.startswith(PNG_SIGNATURE):
        fmt = "png"
        width, height = _inspect_png(data)
    elif data.startswith(JPEG_SIGNATURE):
        fmt = "jpeg"
        width, height = _inspect_jpeg(data)
    else:
        raise ImageInputError(
            415, "unsupported_media_type", "Only PNG and JPEG images are supported."
        )

    if width < MIN_DIMENSION or height < MIN_DIMENSION:
        raise ImageInputError(422, "invalid_dimensions", "Image dimensions are invalid.")
    if width > MAX_DIMENSION or height > MAX_DIMENSION:
        raise ImageInputError(422, "invalid_dimensions", "Image dimensions exceed 256x256.")
    return fmt, width, height


def decode_image(data: bytes, content_type: str | None = None) -> np.ndarray:
    """Decode a validated PNG/JPEG into an RGB uint8 array."""
    fmt, width, height = inspect_image(data, content_type)
    buffer = np.frombuffer(data, dtype=np.uint8)
    decoded = cv2.imdecode(buffer, cv2.IMREAD_COLOR)
    if decoded is None or decoded.size == 0:
        raise ImageInputError(422, "not_an_image", f"Could not decode {fmt.upper()} image.")
    if decoded.shape[0] != height or decoded.shape[1] != width:
        raise ImageInputError(422, "not_an_image", "Decoded dimensions do not match header.")
    if decoded.ndim != 3 or decoded.shape[2] != 3:
        raise ImageInputError(422, "not_an_image", "Image must decode to three color channels.")
    return np.ascontiguousarray(decoded[:, :, ::-1])
