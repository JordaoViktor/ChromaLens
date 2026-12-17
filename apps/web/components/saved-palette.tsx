"use client";

import {
  Check,
  ClipboardCopy,
  Download,
  FileCode2,
  ImageDown,
  Palette,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";

import {
  downloadPalettePng,
  downloadTextFile,
  paletteToCss,
  paletteToJson,
  type SavedColor,
} from "@/lib/palette";

interface SavedPaletteProps {
  colors: SavedColor[];
  hydrated: boolean;
  onRemove: (id: string) => void;
  onClear: () => void;
}

export function SavedPalette({ colors, hydrated, onRemove, onClear }: SavedPaletteProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pngError, setPngError] = useState(false);

  const copyColor = async (entry: SavedColor) => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(entry.hex);
        setCopiedId(entry.id);
        setTimeout(() => setCopiedId((current) => (current === entry.id ? null : current)), 1500);
      }
    } catch {
      // Leave the HEX text selectable as a fallback.
    }
  };

  const exportJson = () => {
    downloadTextFile("chromalens-palette.json", paletteToJson(colors), "application/json");
  };

  const exportCss = () => {
    downloadTextFile("chromalens-palette.css", paletteToCss(colors), "text/css");
  };

  const exportPng = async () => {
    setPngError(false);
    const ok = await downloadPalettePng(colors);
    if (!ok) setPngError(true);
  };

  const hasColors = colors.length > 0;

  return (
    <section
      aria-label="Saved palette"
      data-testid="saved-palette"
      className="rounded-3xl border border-white/10 bg-white/[0.035] p-5 shadow-2xl shadow-black/20 backdrop-blur-xl sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-fuchsia-500/30 to-sky-500/30 text-fuchsia-200 ring-1 ring-white/10">
            <Palette aria-hidden="true" className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-white">Saved palette</h2>
            <p className="text-xs text-slate-400">
              {hasColors
                ? `${colors.length} ${colors.length === 1 ? "color" : "colors"} stored on this device`
                : "Save readings you want to keep — stored locally, never photos"}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportJson}
            disabled={!hasColors}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Download aria-hidden="true" className="h-3.5 w-3.5" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => void exportPng()}
            disabled={!hasColors}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ImageDown aria-hidden="true" className="h-3.5 w-3.5" />
            Export PNG
          </button>
          <button
            type="button"
            onClick={exportCss}
            disabled={!hasColors}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <FileCode2 aria-hidden="true" className="h-3.5 w-3.5" />
            Export CSS
          </button>
          <button
            type="button"
            onClick={onClear}
            disabled={!hasColors}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-rose-200 transition hover:border-rose-400/40 hover:bg-rose-500/15 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
            Clear all
          </button>
        </div>
      </div>

      {pngError ? (
        <p role="alert" className="mt-4 rounded-xl border border-rose-300/25 bg-rose-500/10 px-3 py-2 text-sm text-rose-100">
          Could not render the palette PNG in this browser.
        </p>
      ) : null}

      {hydrated && !hasColors ? (
        <div className="mt-5 flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/15 bg-slate-950/30 px-6 py-10 text-center">
          <Palette aria-hidden="true" className="h-6 w-6 text-slate-500" />
          <p className="text-sm font-medium text-slate-200">No saved colors yet</p>
          <p className="max-w-sm text-xs leading-relaxed text-slate-400">
            Take a reading and press <span className="text-slate-200">Save color</span>. Your
            swatches stay in this browser so you can reuse or export them later.
          </p>
        </div>
      ) : null}

      {hasColors ? (
        <ul className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {colors.map((entry) => (
            <li
              key={entry.id}
              data-testid="saved-color-card"
              data-hex={entry.hex}
              className="group relative overflow-hidden rounded-2xl border border-white/10 bg-slate-950/50 p-3.5 transition hover:border-white/20 hover:bg-slate-950/70"
            >
              <div
                aria-hidden="true"
                className="h-20 w-full rounded-xl ring-1 ring-inset ring-white/15"
                style={{ backgroundColor: entry.hex }}
              />
              <div className="mt-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="select-all font-mono text-sm font-semibold text-white">
                    {entry.hex}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] leading-4 text-slate-400">
                    {entry.rgb.r} {entry.rgb.g} {entry.rgb.b} · {entry.hsl.h}° {entry.hsl.s}%{" "}
                    {entry.hsl.l}%
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void copyColor(entry)}
                    aria-label={`Copy ${entry.hex}`}
                    title={`Copy ${entry.hex}`}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 transition hover:bg-white/10 hover:text-white"
                  >
                    {copiedId === entry.id ? (
                      <Check aria-hidden="true" className="h-4 w-4 text-emerald-300" />
                    ) : (
                      <ClipboardCopy aria-hidden="true" className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemove(entry.id)}
                    aria-label={`Remove ${entry.hex}`}
                    title={`Remove ${entry.hex}`}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-500/20 hover:text-rose-200"
                  >
                    <X aria-hidden="true" className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
