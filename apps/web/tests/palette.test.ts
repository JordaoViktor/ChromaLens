import { describe, expect, it } from "vitest";

import {
  MAX_SAVED_COLORS,
  SAVED_COLORS_KEY,
  addSavedColor,
  loadSavedColors,
  palettePngLayout,
  paletteToCss,
  paletteToJson,
  parseSavedColors,
  persistSavedColors,
  removeSavedColor,
  drawPalettePng,
  type SavedColor,
} from "@/lib/palette";

const blue = {
  hex: "#3B82F6",
  rgb: { r: 59, g: 130, b: 246 },
  hsl: { h: 217, s: 91, l: 60 },
};
const red = {
  hex: "#FF0000",
  rgb: { r: 255, g: 0, b: 0 },
  hsl: { h: 0, s: 100, l: 50 },
};

function makeEntry(hex: string, id = hex): SavedColor {
  return {
    id,
    hex,
    rgb: { r: 1, g: 2, b: 3 },
    hsl: { h: 0, s: 0, l: 0 },
    savedAt: "2026-12-16T00:00:00.000Z",
  };
}

describe("saved palette parsing", () => {
  it("loads valid entries and drops malformed or duplicate values", () => {
    const raw = JSON.stringify([
      { ...addSavedColor([], blue, new Date("2026-12-16T00:00:00Z")).entry, id: "a" },
      { hex: "#bad", rgb: { r: 0, g: 0, b: 0 }, hsl: { h: 0, s: 0, l: 0 } },
      { hex: "#3B82F6", rgb: { r: 59, g: 130, b: 246 }, hsl: { h: 217, s: 91, l: 60 }, id: "b" },
      { hex: "#000000", rgb: { r: 300, g: 0, b: 0 }, hsl: { h: 0, s: 0, l: 0 }, id: "c" },
    ]);
    const parsed = parseSavedColors(raw);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].hex).toBe("#3B82F6");
  });

  it("returns an empty list for invalid storage data", () => {
    expect(parseSavedColors("not json")).toEqual([]);
    expect(parseSavedColors('{"a":1}')).toEqual([]);
    expect(parseSavedColors(null)).toEqual([]);
  });

  it("persists and loads through storage with color-only data", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };
    const colors = addSavedColor([], blue).colors;
    expect(persistSavedColors(storage, colors)).toBe(true);
    expect(store.has(SAVED_COLORS_KEY)).toBe(true);
    const loaded = loadSavedColors(storage);
    expect(loaded).toHaveLength(1);
    expect(loaded[0]).toMatchObject({ hex: "#3B82F6", rgb: blue.rgb, hsl: blue.hsl });
    expect(JSON.stringify(loaded)).not.toContain("image");
  });

  it("handles storage failures gracefully", () => {
    const storage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(loadSavedColors(storage)).toEqual([]);
    expect(persistSavedColors(storage, [])).toBe(false);
  });
});

describe("saved palette operations", () => {
  it("adds newest first and deduplicates by HEX", () => {
    const first = addSavedColor([], blue);
    expect(first.added).toBe(true);
    expect(first.colors[0].hex).toBe("#3B82F6");

    const duplicate = addSavedColor(first.colors, blue);
    expect(duplicate.added).toBe(false);
    expect(duplicate.colors).toBe(first.colors);

    const second = addSavedColor(first.colors, red);
    expect(second.added).toBe(true);
    expect(second.colors.map((entry) => entry.hex)).toEqual(["#FF0000", "#3B82F6"]);
  });

  it("caps the number of saved colors", () => {
    let colors: SavedColor[] = [];
    for (let index = 0; index < MAX_SAVED_COLORS + 5; index += 1) {
      const hex = `#0000${index.toString(16).padStart(2, "0").toUpperCase()}`;
      colors = addSavedColor(colors, {
        hex,
        rgb: { r: 0, g: 0, b: index },
        hsl: { h: 0, s: 0, l: 0 },
      }).colors;
    }
    expect(colors).toHaveLength(MAX_SAVED_COLORS);
  });

  it("removes one entry by id", () => {
    const colors = [makeEntry("#111111", "a"), makeEntry("#222222", "b")];
    expect(removeSavedColor(colors, "a").map((entry) => entry.id)).toEqual(["b"]);
  });
});

describe("palette export formats", () => {
  const colors = [makeEntry("#3B82F6", "a"), makeEntry("#FF0000", "b")];

  it("exports JSON with color values only", () => {
    const parsed = JSON.parse(paletteToJson(colors));
    expect(parsed).toEqual([
      { hex: "#3B82F6", rgb: { r: 1, g: 2, b: 3 }, hsl: { h: 0, s: 0, l: 0 } },
      { hex: "#FF0000", rgb: { r: 1, g: 2, b: 3 }, hsl: { h: 0, s: 0, l: 0 } },
    ]);
  });

  it("exports CSS custom properties", () => {
    expect(paletteToCss(colors)).toBe(
      [
        ":root {",
        "  --chromalens-color-1: #3B82F6;",
        "  --chromalens-color-1-rgb: 1, 2, 3;",
        "  --chromalens-color-2: #FF0000;",
        "  --chromalens-color-2-rgb: 1, 2, 3;",
        "}",
        "",
      ].join("\n"),
    );
  });
});


describe("palette PNG layout", () => {
  it("lays out 1-4 colors in a single row and wraps beyond four", () => {
    expect(palettePngLayout(1)).toMatchObject({ columns: 1, rows: 1, width: 1200 });
    expect(palettePngLayout(4)).toMatchObject({ columns: 4, rows: 1 });
    const five = palettePngLayout(5);
    expect(five.columns).toBe(3);
    expect(five.rows).toBe(2);
    expect(five.height).toBeGreaterThan(palettePngLayout(4).height);
  });

  it("draws palette swatches and labels onto a canvas context", () => {
    const calls: string[] = [];
    const gradient = { addColorStop: () => {} };
    const context = {
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 0,
      font: "",
      textBaseline: "",
      fillRect: () => calls.push("fillRect"),
      createLinearGradient: () => gradient,
      beginPath: () => calls.push("beginPath"),
      moveTo: () => {},
      arcTo: () => {},
      closePath: () => {},
      fill: () => calls.push("fill"),
      stroke: () => calls.push("stroke"),
      fillText: (text: string) => calls.push(`text:${text}`),
    } as unknown as CanvasRenderingContext2D;
    const colors = [makeEntry("#3B82F6", "a"), makeEntry("#FF0000", "b")];
    const layout = drawPalettePng(context, colors);
    expect(layout.width).toBe(1200);
    expect(calls.filter((call) => call.startsWith("text:"))).toEqual(
      expect.arrayContaining(["text:ChromaLens palette", "text:#3B82F6", "text:#FF0000"]),
    );
  });
});
