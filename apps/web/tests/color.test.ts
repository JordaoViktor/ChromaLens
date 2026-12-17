import { describe, expect, it } from "vitest";

import {
  ColorSmoother,
  GRAY_REFERENCE_KEY,
  applyWhiteBalance,
  applyWhiteBalanceToResult,
  computeWhiteBalanceScales,
  deltaE2000,
  deriveDisplayedResult,
  evaluateStability,
  loadGrayReference,
  parseGrayReference,
  persistGrayReference,
  rgbToHex,
  rgbToHsl,
  rgbToLab,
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


describe("Lab and CIEDE2000", () => {
  it("converts sRGB to Lab with D65 whitepoint reference values", () => {
    const white = rgbToLab({ r: 255, g: 255, b: 255 });
    expect(white[0]).toBeCloseTo(100, 1);
    expect(white[1]).toBeCloseTo(0, 1);
    expect(white[2]).toBeCloseTo(0, 1);
    expect(rgbToLab({ r: 0, g: 0, b: 0 })).toEqual([0, 0, 0]);
    const red = rgbToLab({ r: 255, g: 0, b: 0 });
    expect(red[0]).toBeCloseTo(53.24, 1);
    expect(red[1]).toBeCloseTo(80.09, 1);
    expect(red[2]).toBeCloseTo(67.2, 1);
  });

  it("matches Sharma CIEDE2000 reference vectors", () => {
    expect(deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 4);
    expect(deltaE2000([50, 3.1571, -77.2803], [50, 0, -82.7485])).toBeCloseTo(2.8615, 4);
    expect(deltaE2000([50, 2.8361, -74.02], [50, 0, -82.7485])).toBeCloseTo(3.4412, 4);
    expect(deltaE2000([50, -1.3802, -84.2814], [50, 0, -82.7485])).toBeCloseTo(1.0, 4);
    expect(deltaE2000([2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514])).toBeCloseTo(
      0.9082,
      4,
    );
    expect(deltaE2000([50, 2.5, 0], [50, 2.5, 0])).toBe(0);
  });
});

describe("gray reference white balance", () => {
  it("neutralizes a reference sample to its mean grey", () => {
    const reference = { r: 59, g: 130, b: 246 };
    const scales = computeWhiteBalanceScales(reference);
    expect(scales).not.toBeNull();
    const balanced = applyWhiteBalance(reference, reference);
    expect(balanced).toEqual({ r: 145, g: 145, b: 145 });
  });

  it("ignores unusably dark references", () => {
    expect(computeWhiteBalanceScales({ r: 2, g: 3, b: 4 })).toBeNull();
    expect(applyWhiteBalance({ r: 10, g: 20, b: 30 }, { r: 1, g: 2, b: 3 })).toEqual({
      r: 10,
      g: 20,
      b: 30,
    });
  });

  it("applies calibration to an analysis result and drops the raw name hint", () => {
    const result = {
      hex: "#3B82F6",
      rgb: { r: 59, g: 130, b: 246 },
      hsl: { h: 217, s: 91, l: 60 },
      quality: { flags: [], sample_pixels: 100, spatial_spread: 0 },
      nearest_named_color: { name: "dodgerblue", hex: "#1E90FF", delta_e_2000: 5 },
      processing_ms: 1,
    };
    const calibrated = applyWhiteBalanceToResult(result, {
      hex: "#3B82F6",
      rgb: { r: 59, g: 130, b: 246 },
    });
    expect(calibrated.rgb).toEqual({ r: 145, g: 145, b: 145 });
    expect(calibrated.hex).toBe("#919191");
    expect(calibrated.hsl).toEqual({ h: 0, s: 0, l: 57 });
    expect(calibrated.nearest_named_color).toBeUndefined();
    expect(applyWhiteBalanceToResult(result, null)).toBe(result);
  });

  it("parses, persists and loads the reference from storage", () => {
    expect(parseGrayReference("bad")).toBeNull();
    expect(parseGrayReference(JSON.stringify({ rgb: { r: 300, g: 0, b: 0 } }))).toBeNull();
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    };
    const reference = { hex: "#919191", rgb: { r: 145, g: 145, b: 145 } };
    persistGrayReference(storage, reference);
    expect(store.has(GRAY_REFERENCE_KEY)).toBe(true);
    expect(loadGrayReference(storage)).toEqual(reference);
    persistGrayReference(storage, null);
    expect(loadGrayReference(storage)).toBeNull();
  });
});
