import { describe, expect, it } from "vitest";

import {
  ColorSmoother,
  deriveDisplayedResult,
  evaluateStability,
  rgbToHex,
  rgbToHsl,
} from "@/lib/color";

describe("color conversions", () => {
  it("formats HEX uppercase and clamps channels", () => {
    expect(rgbToHex({ r: 59, g: 130, b: 246 })).toBe("#3B82F6");
    expect(rgbToHex({ r: -10, g: 300, b: 15.6 })).toBe("#00FF10");
  });

  it("converts RGB to HSL consistently with the API example", () => {
    expect(rgbToHsl({ r: 59, g: 130, b: 246 })).toEqual({ h: 217, s: 91, l: 60 });
    expect(rgbToHsl({ r: 255, g: 0, b: 0 })).toEqual({ h: 0, s: 100, l: 50 });
    expect(rgbToHsl({ r: 0, g: 0, b: 0 })).toEqual({ h: 0, s: 0, l: 0 });
    expect(rgbToHsl({ r: 255, g: 255, b: 255 })).toEqual({ h: 0, s: 0, l: 100 });
  });

  it("derives HEX, RGB and HSL from the same smoothed RGB", () => {
    const result = deriveDisplayedResult(
      { r: 58.9, g: 130.2, b: 246.4 },
      { flags: [], sample_pixels: 100, spatial_spread: 0 },
      1.5,
    );
    expect(result.rgb).toEqual({ r: 59, g: 130, b: 246 });
    expect(result.hex).toBe("#3B82F6");
    expect(result.hsl).toEqual({ h: 217, s: 91, l: 60 });
  });
});

describe("smoothing", () => {
  it("applies EMA with alpha 0.35 and resets on the first sample", () => {
    const smoother = new ColorSmoother();
    expect(smoother.next({ r: 100, g: 100, b: 100 })).toEqual({
      rgb: { r: 100, g: 100, b: 100 },
      reset: true,
    });
    const second = smoother.next({ r: 150, g: 100, b: 100 });
    expect(second.reset).toBe(false);
    expect(second.rgb.r).toBe(118);
    expect(second.rgb.g).toBe(100);
  });

  it("resets on a large color transition instead of blending distinct colors", () => {
    const smoother = new ColorSmoother();
    smoother.next({ r: 255, g: 0, b: 0 });
    const step = smoother.next({ r: 0, g: 0, b: 255 });
    expect(step.reset).toBe(true);
    expect(step.rgb).toEqual({ r: 0, g: 0, b: 255 });
  });

  it("resets explicitly", () => {
    const smoother = new ColorSmoother();
    smoother.next({ r: 20, g: 20, b: 20 });
    smoother.reset();
    expect(smoother.next({ r: 80, g: 80, b: 80 })).toEqual({
      rgb: { r: 80, g: 80, b: 80 },
      reset: true,
    });
  });
});

describe("temporal stability", () => {
  it("is unknown with one sample, stable with steady samples, unstable on change", () => {
    expect(evaluateStability([{ r: 10, g: 10, b: 10 }])).toBe("unknown");
    expect(
      evaluateStability([
        { r: 10, g: 10, b: 10 },
        { r: 12, g: 10, b: 11 },
      ]),
    ).toBe("stable");
    expect(
      evaluateStability([
        { r: 10, g: 10, b: 10 },
        { r: 40, g: 10, b: 10 },
      ]),
    ).toBe("unstable");
  });
});
