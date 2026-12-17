import { deltaE2000, rgbToLab, type AnalysisResult, type NamedColor } from "./color";
import { NAMED_COLORS } from "./named-colors";

const MEDIAN_FILTER_MIN_DIMENSION = 16;

const DARK_LUMA_THRESHOLD = 0.08;
const NEAR_BLACK_LEVEL = 8;
const DARK_FRACTION_THRESHOLD = 0.5;
const CLIP_LEVEL = 248;
const CLIP_FRACTION_THRESHOLD = 0.25;
const GLARE_LUMA_THRESHOLD = 0.85;
const GLARE_SATURATION_MAX = 0.15;
const GLARE_FRACTION_THRESHOLD = 0.3;
const MIXED_MEDIAN_DELTA_E = 12;
const MIXED_P90_DELTA_E = 25;
const SMALL_SAMPLE_PIXELS = 16;

function roundHalfEven(value: number): number {
  const floor = Math.floor(value);
  const diff = value - floor;
  if (Math.abs(diff - 0.5) < 1e-9) {
    return floor % 2 === 0 ? floor : floor + 1;
  }
  return Math.round(value);
}

function clampRound(value: number): number {
  return Math.min(255, Math.max(0, roundHalfEven(value)));
}

function hexFromRgb(r: number, g: number, b: number): string {
  return `#${r.toString(16).padStart(2, "0").toUpperCase()}${g
    .toString(16)
    .padStart(2, "0")
    .toUpperCase()}${b.toString(16).padStart(2, "0").toUpperCase()}`;
}

function hslFromRgb(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const lightness = (max + min) / 2;
  let hue = 0;
  let saturation = 0;
  if (max !== min) {
    const delta = max - min;
    saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
    if (max === rn) {
      hue = ((gn - bn) / delta + (gn < bn ? 6 : 0)) / 6;
    } else if (max === gn) {
      hue = ((bn - rn) / delta + 2) / 6;
    } else {
      hue = ((rn - gn) / delta + 4) / 6;
    }
  }
  const h = ((roundHalfEven(hue * 360) % 360) + 360) % 360;
  return {
    h,
    s: Math.min(100, Math.max(0, roundHalfEven(saturation * 100))),
    l: Math.min(100, Math.max(0, roundHalfEven(lightness * 100))),
  };
}

function medianFilter3x3(
  pixels: Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  const output = new Uint8Array(pixels.length);
  const window = new Float64Array(9);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      for (let channel = 0; channel < 3; channel += 1) {
        let index = 0;
        for (let dy = -1; dy <= 1; dy += 1) {
          const yy = Math.min(height - 1, Math.max(0, y + dy));
          for (let dx = -1; dx <= 1; dx += 1) {
            const xx = Math.min(width - 1, Math.max(0, x + dx));
            window[index] = pixels[(yy * width + xx) * 3 + channel];
            index += 1;
          }
        }
        window.sort();
        output[(y * width + x) * 3 + channel] = window[4];
      }
    }
  }
  return output;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const count = sorted.length;
  if (count === 0) return 0;
  const middle = Math.floor(count / 2);
  return count % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

function percentile(sorted: number[], q: number): number {
  const count = sorted.length;
  if (count === 0) return 0;
  if (count === 1) return sorted[0];
  const position = (count - 1) * q;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  const weight = position - lower;
  return sorted[lower] + (sorted[upper] - sorted[lower]) * weight;
}

function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  return roundHalfEven(value * factor) / factor;
}

export function analyzeRgbArrayOnDevice(
  input: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
): Omit<AnalysisResult, "processing_ms"> {
  if (width <= 0 || height <= 0 || input.length < width * height * 3) {
    throw new Error("Invalid RGB pixel buffer.");
  }
  const raw = new Uint8Array(width * height * 3);
  for (let index = 0; index < raw.length; index += 1) {
    raw[index] = input[index];
  }
  const pixels =
    Math.min(width, height) >= MEDIAN_FILTER_MIN_DIMENSION
      ? medianFilter3x3(raw, width, height)
      : raw;

  const count = width * height;
  const reds = new Array<number>(count);
  const greens = new Array<number>(count);
  const blues = new Array<number>(count);
  for (let i = 0; i < count; i += 1) {
    reds[i] = pixels[i * 3];
    greens[i] = pixels[i * 3 + 1];
    blues[i] = pixels[i * 3 + 2];
  }
  const r = clampRound(median(reds));
  const g = clampRound(median(greens));
  const b = clampRound(median(blues));
  const hsl = hslFromRgb(r, g, b);

  const flags: string[] = [];
  if (count < SMALL_SAMPLE_PIXELS) flags.push("small_sample");

  let darkCount = 0;
  let clippedCount = 0;
  let glareCount = 0;
  const lumas = new Array<number>(count);
  for (let i = 0; i < count; i += 1) {
    const pr = pixels[i * 3] / 255;
    const pg = pixels[i * 3 + 1] / 255;
    const pb = pixels[i * 3 + 2] / 255;
    const luma = 0.2126 * pr + 0.7152 * pg + 0.0722 * pb;
    lumas[i] = luma;
    if (luma <= NEAR_BLACK_LEVEL / 255) darkCount += 1;
    if (
      pixels[i * 3] >= CLIP_LEVEL ||
      pixels[i * 3 + 1] >= CLIP_LEVEL ||
      pixels[i * 3 + 2] >= CLIP_LEVEL
    ) {
      clippedCount += 1;
    }
    const max = Math.max(pr, pg, pb);
    const min = Math.min(pr, pg, pb);
    const saturation = max > 0 ? (max - min) / Math.max(max, 1e-6) : 0;
    if (luma >= GLARE_LUMA_THRESHOLD && saturation <= GLARE_SATURATION_MAX) {
      glareCount += 1;
    }
  }
  const medianLuma = median(lumas);
  if (
    medianLuma <= DARK_LUMA_THRESHOLD ||
    darkCount / count > DARK_FRACTION_THRESHOLD
  ) {
    flags.push("too_dark");
  }
  if (clippedCount / count > CLIP_FRACTION_THRESHOLD) flags.push("clipped");
  if (glareCount / count > GLARE_FRACTION_THRESHOLD) flags.push("glare");

  const medianLab = rgbToLab({ r, g, b });
  const distances = new Array<number>(count);
  for (let i = 0; i < count; i += 1) {
    const pixelLab = rgbToLab({
      r: pixels[i * 3],
      g: pixels[i * 3 + 1],
      b: pixels[i * 3 + 2],
    });
    const dl = pixelLab[0] - medianLab[0];
    const da = pixelLab[1] - medianLab[1];
    const db = pixelLab[2] - medianLab[2];
    distances[i] = Math.sqrt(dl * dl + da * da + db * db);
  }
  const sortedDistances = [...distances].sort((a, b2) => a - b2);
  const spatialSpread = roundTo(median(sortedDistances), 2);
  const p90 = percentile(sortedDistances, 0.9);
  if (spatialSpread > MIXED_MEDIAN_DELTA_E || p90 > MIXED_P90_DELTA_E) {
    flags.push("mixed");
  }

  let nearest: NamedColor = { name: "gray", hex: "#808080", delta_e_2000: 0 };
  let bestDelta = Number.POSITIVE_INFINITY;
  for (const [name, hexValue] of Object.entries(NAMED_COLORS)) {
    const value = hexValue.slice(1);
    const candidate: [number, number, number] = [
      parseInt(value.slice(0, 2), 16),
      parseInt(value.slice(2, 4), 16),
      parseInt(value.slice(4, 6), 16),
    ];
    const delta = deltaE2000(medianLab, rgbToLab({ r: candidate[0], g: candidate[1], b: candidate[2] }));
    if (delta < bestDelta) {
      bestDelta = delta;
      nearest = { name, hex: hexValue, delta_e_2000: roundTo(delta, 2) };
    }
  }

  return {
    hex: hexFromRgb(r, g, b),
    rgb: { r, g, b },
    hsl,
    quality: {
      flags,
      sample_pixels: count,
      spatial_spread: spatialSpread,
    },
    nearest_named_color: nearest,
  };
}

async function decodeBlobToRgb(blob: Blob): Promise<{ data: Uint8Array; width: number; height: number }> {
  const image = await createImageBitmap(blob);
  try {
    const width = image.width;
    const height = image.height;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Canvas is unavailable for on-device analysis.");
    context.drawImage(image, 0, 0);
    const imageData = context.getImageData(0, 0, width, height).data;
    const rgb = new Uint8Array(width * height * 3);
    for (let i = 0, j = 0; i < imageData.length; i += 4, j += 3) {
      rgb[j] = imageData[i];
      rgb[j + 1] = imageData[i + 1];
      rgb[j + 2] = imageData[i + 2];
    }
    return { data: rgb, width, height };
  } finally {
    image.close();
  }
}

export async function analyzeRoiOnDevice(
  blob: Blob,
  signal?: AbortSignal,
): Promise<AnalysisResult> {
  if (signal?.aborted) {
    const error = new Error("Aborted");
    error.name = "AbortError";
    throw error;
  }
  const start = typeof performance !== "undefined" ? performance.now() : Date.now();
  const { data, width, height } = await decodeBlobToRgb(blob);
  if (signal?.aborted) {
    const error = new Error("Aborted");
    error.name = "AbortError";
    throw error;
  }
  const result = analyzeRgbArrayOnDevice(data, width, height);
  const end = typeof performance !== "undefined" ? performance.now() : Date.now();
  return { ...result, processing_ms: roundTo(end - start, 2) };
}
