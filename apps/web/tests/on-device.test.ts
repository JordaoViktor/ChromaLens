import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { analyzeRgbArrayOnDevice } from "@/lib/on-device";

interface CaseSpec {
  name: string;
  width: number;
  height: number;
  kind: "solid" | "split" | "noise";
  color?: [number, number, number];
  colors?: Array<[number, number, number]>;
  base?: [number, number, number];
  amplitude?: number;
  seed?: number;
}

interface ParityCase {
  spec: CaseSpec;
  expected: {
    hex: string;
    rgb: { r: number; g: number; b: number };
    hsl: { h: number; s: number; l: number };
    quality: { flags: string[]; sample_pixels: number; spatial_spread: number };
    nearest_named_color: { name: string; hex: string; delta_e_2000: number };
  };
}

const goldenPath = path.resolve(process.cwd(), "../../tests/parity/roi-cases.json");
const parityCases = JSON.parse(readFileSync(goldenPath, "utf8")) as ParityCase[];

function buildPixels(spec: CaseSpec): Uint8Array {
  const { width, height } = spec;
  const data = new Uint8Array(width * height * 3);
  const put = (x: number, y: number, color: [number, number, number]) => {
    const base = (y * width + x) * 3;
    data[base] = color[0];
    data[base + 1] = color[1];
    data[base + 2] = color[2];
  };
  if (spec.kind === "solid" && spec.color) {
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) put(x, y, spec.color);
    }
  } else if (spec.kind === "split" && spec.colors) {
    const [c0, c1] = spec.colors;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) put(x, y, x < Math.floor(width / 2) ? c0 : c1);
    }
  } else if (spec.kind === "noise" && spec.base && spec.amplitude !== undefined) {
    let state = (spec.seed ?? 0) >>> 0;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const color: [number, number, number] = [0, 0, 0];
        for (let c = 0; c < 3; c += 1) {
          state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
          const delta = (state % (2 * spec.amplitude + 1)) - spec.amplitude;
          color[c] = Math.max(0, Math.min(255, spec.base[c] + delta));
        }
        put(x, y, color);
      }
    }
  }
  return data;
}

describe("on-device estimator parity with Python", () => {
  for (const parityCase of parityCases) {
    it(`matches Python for ${parityCase.spec.name}`, () => {
      const pixels = buildPixels(parityCase.spec);
      const result = analyzeRgbArrayOnDevice(
        pixels,
        parityCase.spec.width,
        parityCase.spec.height,
      );
      expect(result).toEqual(parityCase.expected);
    });
  }

  it("rejects invalid buffers", () => {
    expect(() => analyzeRgbArrayOnDevice(new Uint8Array(3), 2, 2)).toThrow();
    expect(() => analyzeRgbArrayOnDevice(new Uint8Array(0), 0, 0)).toThrow();
  });
});
