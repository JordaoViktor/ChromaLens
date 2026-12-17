from __future__ import annotations

from pydantic import BaseModel, Field


class RGB(BaseModel):
    r: int = Field(ge=0, le=255)
    g: int = Field(ge=0, le=255)
    b: int = Field(ge=0, le=255)


class HSL(BaseModel):
    h: int = Field(ge=0, le=359)
    s: int = Field(ge=0, le=100)
    l: int = Field(ge=0, le=100)  # noqa: E741 - JSON key name


class Quality(BaseModel):
    flags: list[str]
    sample_pixels: int
    spatial_spread: float = Field(
        ge=0,
        description=(
            "Median CIE76 Delta E (D65, sRGB) between each patch pixel and the "
            "patch median Lab color. Units are Delta E 1976; 0 means a uniform patch."
        ),
    )


class AnalyzeResponse(BaseModel):
    hex: str
    rgb: RGB
    hsl: HSL
    quality: Quality
    processing_ms: float


class ErrorBody(BaseModel):
    code: str
    message: str


class ErrorResponse(BaseModel):
    error: ErrorBody
