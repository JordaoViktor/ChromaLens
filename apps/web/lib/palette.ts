import type { AnalysisResult, HSL, RGB } from "./color";

export const SAVED_COLORS_KEY = "chromalens.saved-colors.v1";
export const MAX_SAVED_COLORS = 24;

export interface SavedColor {
  id: string;
  hex: string;
  rgb: RGB;
  hsl: HSL;
  savedAt: string;
}

export interface AddSavedColorResult {
  colors: SavedColor[];
  added: boolean;
  entry: SavedColor | null;
}

const HEX_PATTERN = /^#[0-9A-F]{6}$/;

function isChannel(value: unknown, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max;
}

function isRgb(value: unknown): value is RGB {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return isChannel(record.r, 255) && isChannel(record.g, 255) && isChannel(record.b, 255);
}

function isHsl(value: unknown): value is HSL {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    isChannel(record.h, 359) && isChannel(record.s, 100) && isChannel(record.l, 100)
  );
}

export function parseSavedColor(value: unknown): SavedColor | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.hex !== "string" || !HEX_PATTERN.test(record.hex)) return null;
  if (!isRgb(record.rgb) || !isHsl(record.hsl)) return null;
  const id = typeof record.id === "string" && record.id.length > 0 ? record.id : null;
  if (!id) return null;
  const savedAt =
    typeof record.savedAt === "string" && !Number.isNaN(Date.parse(record.savedAt))
      ? record.savedAt
      : new Date(0).toISOString();
  return {
    id,
    hex: record.hex.toUpperCase(),
    rgb: { r: record.rgb.r, g: record.rgb.g, b: record.rgb.b },
    hsl: { h: record.hsl.h, s: record.hsl.s, l: record.hsl.l },
    savedAt,
  };
}

export function parseSavedColors(raw: string | null): SavedColor[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: SavedColor[] = [];
    for (const item of parsed) {
      const color = parseSavedColor(item);
      if (!color || seen.has(color.hex)) continue;
      seen.add(color.hex);
      result.push(color);
      if (result.length >= MAX_SAVED_COLORS) break;
    }
    return result;
  } catch {
    return [];
  }
}

export function loadSavedColors(storage: Pick<Storage, "getItem"> | null): SavedColor[] {
  if (!storage) return [];
  try {
    return parseSavedColors(storage.getItem(SAVED_COLORS_KEY));
  } catch {
    return [];
  }
}

export function persistSavedColors(
  storage: Pick<Storage, "setItem"> | null,
  colors: SavedColor[],
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SAVED_COLORS_KEY, JSON.stringify(colors));
    return true;
  } catch {
    return false;
  }
}

function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function addSavedColor(
  colors: SavedColor[],
  color: Pick<AnalysisResult, "hex" | "rgb" | "hsl">,
  now: Date = new Date(),
): AddSavedColorResult {
  const hex = color.hex.toUpperCase();
  const existing = colors.find((entry) => entry.hex === hex);
  if (existing) return { colors, added: false, entry: existing };
  const entry: SavedColor = {
    id: newId(),
    hex,
    rgb: { ...color.rgb },
    hsl: { ...color.hsl },
    savedAt: now.toISOString(),
  };
  return {
    colors: [entry, ...colors].slice(0, MAX_SAVED_COLORS),
    added: true,
    entry,
  };
}

export function removeSavedColor(colors: SavedColor[], id: string): SavedColor[] {
  return colors.filter((entry) => entry.id !== id);
}

export function paletteToJson(colors: SavedColor[]): string {
  return JSON.stringify(
    colors.map((entry) => ({
      hex: entry.hex,
      rgb: entry.rgb,
      hsl: entry.hsl,
    })),
    null,
    2,
  );
}

export function paletteToCss(colors: SavedColor[]): string {
  const lines = [":root {"];
  colors.forEach((entry, index) => {
    const position = index + 1;
    lines.push(`  --chromalens-color-${position}: ${entry.hex};`);
    lines.push(
      `  --chromalens-color-${position}-rgb: ${entry.rgb.r}, ${entry.rgb.g}, ${entry.rgb.b};`,
    );
  });
  lines.push("}");
  return `${lines.join("\n")}\n`;
}

export function downloadBlobFile(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string,
): void {
  downloadBlobFile(filename, new Blob([content], { type: `${mimeType};charset=utf-8` }));
}

export interface PalettePngLayout {
  width: number;
  height: number;
  columns: number;
  rows: number;
  padding: number;
  gap: number;
  headerHeight: number;
  cardWidth: number;
  swatchHeight: number;
  labelHeight: number;
  cardHeight: number;
}

export function palettePngLayout(count: number): PalettePngLayout {
  const width = 1200;
  const padding = 48;
  const gap = 24;
  const headerHeight = 92;
  const swatchHeight = 260;
  const labelHeight = 78;
  const cardHeight = swatchHeight + labelHeight;
  const safeCount = Math.max(1, count);
  const columns = safeCount <= 4 ? safeCount : 3;
  const rows = Math.max(1, Math.ceil(safeCount / columns));
  const cardWidth = (width - padding * 2 - gap * (columns - 1)) / columns;
  const height =
    padding * 2 + headerHeight + rows * cardHeight + (rows - 1) * gap + 24;
  return {
    width,
    height,
    columns,
    rows,
    padding,
    gap,
    headerHeight,
    cardWidth,
    swatchHeight,
    labelHeight,
    cardHeight,
  };
}

function roundedRectPath(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

export function drawPalettePng(
  context: CanvasRenderingContext2D,
  colors: SavedColor[],
): { width: number; height: number } {
  const layout = palettePngLayout(colors.length);
  const {
    width,
    height,
    columns,
    padding,
    gap,
    headerHeight,
    cardWidth,
    swatchHeight,
    cardHeight,
  } = layout;

  context.fillStyle = "#070b18";
  context.fillRect(0, 0, width, height);

  const gradient = context.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, "rgba(56, 189, 248, 0.14)");
  gradient.addColorStop(1, "rgba(192, 38, 211, 0.12)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);

  context.fillStyle = "#FFFFFF";
  context.font = "700 34px ui-sans-serif, system-ui, -apple-system, sans-serif";
  context.textBaseline = "top";
  context.fillText("ChromaLens palette", padding, padding);
  context.fillStyle = "#94A3B8";
  context.font = "500 17px ui-sans-serif, system-ui, -apple-system, sans-serif";
  context.fillText(
    `${colors.length} ${colors.length === 1 ? "color" : "colors"}`,
    padding,
    padding + 46,
  );

  const startY = padding + headerHeight;
  colors.forEach((entry, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const x = padding + column * (cardWidth + gap);
    const y = startY + row * (cardHeight + gap);

    context.fillStyle = "rgba(15, 23, 42, 0.72)";
    roundedRectPath(context, x, y, cardWidth, cardHeight, 22);
    context.fill();
    context.strokeStyle = "rgba(255, 255, 255, 0.12)";
    context.lineWidth = 1;
    context.stroke();

    context.fillStyle = entry.hex;
    roundedRectPath(context, x + 12, y + 12, cardWidth - 24, swatchHeight - 24, 16);
    context.fill();
    context.strokeStyle = "rgba(255, 255, 255, 0.18)";
    context.stroke();

    context.fillStyle = "#FFFFFF";
    context.font = "600 22px ui-monospace, SFMono-Regular, Menlo, monospace";
    context.textBaseline = "top";
    context.fillText(entry.hex, x + 14, y + swatchHeight + 10);

    context.fillStyle = "#94A3B8";
    context.font = "500 14px ui-monospace, SFMono-Regular, Menlo, monospace";
    context.fillText(
      `${entry.rgb.r} ${entry.rgb.g} ${entry.rgb.b} · ${entry.hsl.h}° ${entry.hsl.s}% ${entry.hsl.l}%`,
      x + 14,
      y + swatchHeight + 42,
    );
  });

  context.fillStyle = "rgba(148, 163, 184, 0.8)";
  context.font = "500 14px ui-sans-serif, system-ui, -apple-system, sans-serif";
  context.textBaseline = "bottom";
  context.fillText(
    "Local-first color picker · saved palette",
    padding,
    height - padding,
  );

  return { width, height };
}

export async function paletteToPngBlob(colors: SavedColor[]): Promise<Blob | null> {
  const layout = palettePngLayout(colors.length);
  const canvas = document.createElement("canvas");
  canvas.width = layout.width;
  canvas.height = layout.height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  drawPalettePng(context, colors);
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
}

export async function downloadPalettePng(colors: SavedColor[]): Promise<boolean> {
  const blob = await paletteToPngBlob(colors);
  if (!blob) return false;
  downloadBlobFile("chromalens-palette.png", blob);
  return true;
}
