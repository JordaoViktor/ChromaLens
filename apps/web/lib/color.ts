export interface RGB {
  r: number;
  g: number;
  b: number;
}

export interface HSL {
  h: number;
  s: number;
  l: number;
}

export interface Quality {
  flags: string[];
  sample_pixels: number;
  spatial_spread: number;
}

export interface NamedColor {
  name: string;
  hex: string;
  delta_e_2000: number;
}

export interface AnalysisResult {
  hex: string;
  rgb: RGB;
  hsl: HSL;
  quality: Quality;
  nearest_named_color?: NamedColor;
  processing_ms: number;
}

export interface PaletteColor {
  hex: string;
  rgb: RGB;
  hsl: HSL;
  percentage: number;
  nearest_named_color: NamedColor;
}

export interface PaletteResult {
  colors: PaletteColor[];
  sample_pixels: number;
  used_foreground_mask: boolean;
  foreground_pixels: number;
  processing_ms: number;
}

export interface GrayReference {
  hex: string;
  rgb: RGB;
}

export const GRAY_REFERENCE_KEY = "chromalens.gray-reference.v1";

export type Stability = "unknown" | "stable" | "unstable";

export function clampRgb(value: number): number {
  return Math.min(255, Math.max(0, Math.round(value)));
}

export function rgbToHex(rgb: RGB): string {
  const r = clampRgb(rgb.r).toString(16).padStart(2, "0").toUpperCase();
  const g = clampRgb(rgb.g).toString(16).padStart(2, "0").toUpperCase();
  const b = clampRgb(rgb.b).toString(16).padStart(2, "0").toUpperCase();
  return `#${r}${g}${b}`;
}

export function rgbToHsl(rgb: RGB): HSL {
  const r = clampRgb(rgb.r) / 255;
  const g = clampRgb(rgb.g) / 255;
  const b = clampRgb(rgb.b) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const delta = max - min;
    s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
    if (max === r) {
      h = ((g - b) / delta + (g < b ? 6 : 0)) / 6;
    } else if (max === g) {
      h = ((b - r) / delta + 2) / 6;
    } else {
      h = ((r - g) / delta + 4) / 6;
    }
  }
  return {
    h: ((Math.round(h * 360) % 360) + 360) % 360,
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export const SMOOTHING_ALPHA = 0.35;
export const LARGE_TRANSITION_DISTANCE = 90;
export const STABILITY_MAX_RANGE = 12;
export const STABILITY_WINDOW = 5;

export function rgbDistance(a: RGB, b: RGB): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

export interface SmoothedStep {
  rgb: RGB;
  reset: boolean;
}

export class ColorSmoother {
  private current: [number, number, number] | null = null;

  reset(): void {
    this.current = null;
  }

  next(sample: RGB): SmoothedStep {
    if (this.current === null) {
      this.current = [sample.r, sample.g, sample.b];
      return { rgb: { ...sample }, reset: true };
    }
    const currentRgb: RGB = {
      r: this.current[0],
      g: this.current[1],
      b: this.current[2],
    };
    if (rgbDistance(currentRgb, sample) > LARGE_TRANSITION_DISTANCE) {
      this.current = [sample.r, sample.g, sample.b];
      return { rgb: { ...sample }, reset: true };
    }
    this.current = [
      this.current[0] + SMOOTHING_ALPHA * (sample.r - this.current[0]),
      this.current[1] + SMOOTHING_ALPHA * (sample.g - this.current[1]),
      this.current[2] + SMOOTHING_ALPHA * (sample.b - this.current[2]),
    ];
    return {
      rgb: {
        r: clampRgb(this.current[0]),
        g: clampRgb(this.current[1]),
        b: clampRgb(this.current[2]),
      },
      reset: false,
    };
  }
}

export function evaluateStability(samples: RGB[]): Stability {
  if (samples.length < 2) return "unknown";
  const window = samples.slice(-STABILITY_WINDOW);
  let maxRange = 0;
  for (const channel of ["r", "g", "b"] as const) {
    const values = window.map((sample) => sample[channel]);
    maxRange = Math.max(maxRange, Math.max(...values) - Math.min(...values));
  }
  return maxRange <= STABILITY_MAX_RANGE ? "stable" : "unstable";
}

export function deriveDisplayedResult(
  smoothed: RGB,
  quality: Quality,
  processingMs: number,
): AnalysisResult {
  const rgb: RGB = {
    r: clampRgb(smoothed.r),
    g: clampRgb(smoothed.g),
    b: clampRgb(smoothed.b),
  };
  return {
    hex: rgbToHex(rgb),
    rgb,
    hsl: rgbToHsl(rgb),
    quality,
    processing_ms: processingMs,
  };
}


export function rgbToLab(rgb: RGB): [number, number, number] {
  const normalize = (channel: number): number => {
    const c = clampRgb(channel) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const r = normalize(rgb.r);
  const g = normalize(rgb.g);
  const b = normalize(rgb.b);
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = (0.2126729 * r + 0.7151522 * g + 0.072175 * b) / 1.0;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
  const epsilon = 216 / 24389;
  const kappa = 24389 / 27;
  const f = (value: number): number =>
    value > epsilon ? Math.cbrt(value) : (kappa * value + 16) / 116;
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function hueAngleDegrees(b: number, a: number): number {
  if (a === 0 && b === 0) return 0;
  return ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
}

function cosDegrees(value: number): number {
  return Math.cos((value * Math.PI) / 180);
}

function sinDegrees(value: number): number {
  return Math.sin((value * Math.PI) / 180);
}

export function deltaE2000(
  lab1: [number, number, number],
  lab2: [number, number, number],
): number {
  const [l1, a1, b1] = lab1;
  const [l2, a2, b2] = lab2;

  const c1 = Math.hypot(a1, b1);
  const c2 = Math.hypot(a2, b2);
  const cBar = (c1 + c2) / 2;
  const cBar7 = cBar ** 7;
  const g = 0.5 * (1 - Math.sqrt(cBar7 / (cBar7 + 25 ** 7)));

  const a1p = (1 + g) * a1;
  const a2p = (1 + g) * a2;
  const c1p = Math.hypot(a1p, b1);
  const c2p = Math.hypot(a2p, b2);
  const h1p = hueAngleDegrees(b1, a1p);
  const h2p = hueAngleDegrees(b2, a2p);

  const dLp = l2 - l1;
  const dCp = c2p - c1p;
  let dHp = 0;
  if (c1p * c2p !== 0) {
    const delta = h2p - h1p;
    if (Math.abs(delta) <= 180) dHp = delta;
    else if (delta > 180) dHp = delta - 360;
    else dHp = delta + 360;
  }
  const dBigHp = 2 * Math.sqrt(c1p * c2p) * sinDegrees(dHp / 2);

  const lBar = (l1 + l2) / 2;
  const cBarP = (c1p + c2p) / 2;
  let hBarP = 0;
  if (c1p * c2p === 0) {
    hBarP = h1p + h2p;
  } else if (Math.abs(h1p - h2p) <= 180) {
    hBarP = (h1p + h2p) / 2;
  } else if (h1p + h2p < 360) {
    hBarP = (h1p + h2p + 360) / 2;
  } else {
    hBarP = (h1p + h2p - 360) / 2;
  }

  const t =
    1 -
    0.17 * cosDegrees(hBarP - 30) +
    0.24 * cosDegrees(2 * hBarP) +
    0.32 * cosDegrees(3 * hBarP + 6) -
    0.2 * cosDegrees(4 * hBarP - 63);
  const deltaTheta = 30 * Math.exp(-(((hBarP - 275) / 25) ** 2));
  const cBarP7 = cBarP ** 7;
  const rc = 2 * Math.sqrt(cBarP7 / (cBarP7 + 25 ** 7));
  const sl = 1 + (0.015 * (lBar - 50) ** 2) / Math.sqrt(20 + (lBar - 50) ** 2);
  const sc = 1 + 0.045 * cBarP;
  const sh = 1 + 0.015 * cBarP * t;
  const rt = -sinDegrees(2 * deltaTheta) * rc;

  const termL = dLp / sl;
  const termC = dCp / sc;
  const termH = dBigHp / sh;
  return Math.sqrt(termL ** 2 + termC ** 2 + termH ** 2 + rt * termC * termH);
}

export interface WhiteBalanceScales {
  r: number;
  g: number;
  b: number;
}

const MIN_REFERENCE_CHANNEL = 8;
const MIN_SCALE = 0.25;
const MAX_SCALE = 4;

export function computeWhiteBalanceScales(reference: RGB): WhiteBalanceScales | null {
  const minChannel = Math.min(reference.r, reference.g, reference.b);
  const maxChannel = Math.max(reference.r, reference.g, reference.b);
  if (minChannel < MIN_REFERENCE_CHANNEL || maxChannel <= 0) return null;
  const target = (reference.r + reference.g + reference.b) / 3;
  const clampScale = (value: number): number =>
    Math.min(MAX_SCALE, Math.max(MIN_SCALE, value));
  return {
    r: clampScale(target / reference.r),
    g: clampScale(target / reference.g),
    b: clampScale(target / reference.b),
  };
}

export function applyWhiteBalance(rgb: RGB, reference: RGB): RGB {
  const scales = computeWhiteBalanceScales(reference);
  if (!scales) return { ...rgb };
  return {
    r: clampRgb(rgb.r * scales.r),
    g: clampRgb(rgb.g * scales.g),
    b: clampRgb(rgb.b * scales.b),
  };
}

export function applyWhiteBalanceToResult(
  result: AnalysisResult,
  reference: GrayReference | null,
): AnalysisResult {
  if (!reference) return result;
  const scales = computeWhiteBalanceScales(reference.rgb);
  if (!scales) return result;
  const rgb: RGB = {
    r: clampRgb(result.rgb.r * scales.r),
    g: clampRgb(result.rgb.g * scales.g),
    b: clampRgb(result.rgb.b * scales.b),
  };
  return {
    ...result,
    rgb,
    hex: rgbToHex(rgb),
    hsl: rgbToHsl(rgb),
    nearest_named_color: undefined,
  };
}

export function parseGrayReference(raw: string | null): GrayReference | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const record = parsed as Record<string, unknown>;
    const rgb = record.rgb as Record<string, unknown> | undefined;
    if (!rgb) return null;
    const channels = [rgb.r, rgb.g, rgb.b];
    if (
      channels.some(
        (value) =>
          typeof value !== "number" ||
          !Number.isInteger(value) ||
          value < 0 ||
          value > 255,
      )
    ) {
      return null;
    }
    const refRgb: RGB = { r: rgb.r as number, g: rgb.g as number, b: rgb.b as number };
    return { hex: rgbToHex(refRgb), rgb: refRgb };
  } catch {
    return null;
  }
}

export function loadGrayReference(
  storage: Pick<Storage, "getItem"> | null,
): GrayReference | null {
  if (!storage) return null;
  try {
    return parseGrayReference(storage.getItem(GRAY_REFERENCE_KEY));
  } catch {
    return null;
  }
}

export function persistGrayReference(
  storage: Pick<Storage, "setItem" | "removeItem"> | null,
  reference: GrayReference | null,
): void {
  if (!storage) return;
  try {
    if (reference) {
      storage.setItem(GRAY_REFERENCE_KEY, JSON.stringify(reference));
    } else {
      storage.removeItem(GRAY_REFERENCE_KEY);
    }
  } catch {
    // Storage is optional; calibration still works for the current session.
  }
}
