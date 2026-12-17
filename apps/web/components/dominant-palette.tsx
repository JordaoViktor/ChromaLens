"use client";

import {
  BookmarkCheck,
  BookmarkPlus,
  BoxSelect,
  Layers,
  Loader2,
  Pipette,
  X,
} from "lucide-react";

import type { PaletteResult } from "@/lib/color";
import type { NormalizedRect } from "@/lib/roi";

interface DominantPaletteProps {
  active: boolean;
  requiresApi: boolean;
  result: PaletteResult | null;
  loading: boolean;
  error: string | null;
  k: number;
  onKChange: (k: number) => void;
  onAnalyze: () => void;
  selecting: boolean;
  onToggleSelecting: () => void;
  selectionRect: NormalizedRect | null;
  onClearSelection: () => void;
  onExtractForeground: () => void;
  savedHexes: Set<string>;
  onSaveColor: (color: { hex: string; rgb: { r: number; g: number; b: number }; hsl: { h: number; s: number; l: number } }) => void;
}

export function DominantPalette({
  active,
  requiresApi,
  result,
  loading,
  error,
  k,
  onKChange,
  onAnalyze,
  selecting,
  onToggleSelecting,
  selectionRect,
  onClearSelection,
  onExtractForeground,
  savedHexes,
  onSaveColor,
}: DominantPaletteProps) {
  const hasSelection = Boolean(selectionRect);

  return (
    <section
      aria-label="Dominant palette"
      data-testid="dominant-palette"
      className="rounded-3xl border border-white/10 bg-white/[0.035] p-5 shadow-2xl shadow-black/20 backdrop-blur-xl sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500/30 to-emerald-500/30 text-sky-200 ring-1 ring-white/10">
            <Layers aria-hidden="true" className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-white">Dominant palette</h2>
            <p className="text-xs text-slate-400">
              Cluster the whole frame in Lab — separate from the center-patch reading
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Palette size"
            className="flex items-center rounded-xl border border-white/10 bg-white/5 p-1"
          >
            {[3, 4, 5].map((size) => (
              <button
                key={size}
                type="button"
                aria-label={`Palette size ${size}`}
                aria-pressed={k === size}
                onClick={() => onKChange(size)}
                className={`min-h-9 min-w-9 rounded-lg px-2.5 text-xs font-semibold transition ${
                  k === size ? "bg-white text-slate-950" : "text-slate-300 hover:bg-white/10"
                }`}
              >
                {size}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onAnalyze}
            disabled={loading || !active || requiresApi}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-500 px-3.5 py-2 text-xs font-semibold text-white shadow-lg shadow-sky-950/50 transition hover:from-sky-400 hover:to-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? (
              <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Pipette aria-hidden="true" className="h-3.5 w-3.5" />
            )}
            {loading ? "Analyzing…" : "Extract palette"}
          </button>
          <button
            type="button"
            aria-pressed={selecting}
            onClick={onToggleSelecting}
            disabled={loading || !active || requiresApi}
            className={`inline-flex min-h-10 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
              selecting
                ? "border-fuchsia-300/40 bg-fuchsia-400/15 text-fuchsia-100"
                : "border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"
            }`}
          >
            <BoxSelect aria-hidden="true" className="h-3.5 w-3.5" />
            {selecting ? "Selecting region…" : "Select foreground region"}
          </button>
        </div>
      </div>

      {requiresApi ? (
        <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-300">
          Dominant palette and foreground GrabCut require the <span className="text-white">Local API</span>{" "}
          engine. Live color sampling is still available with On-device selected.
        </p>
      ) : null}

      {selecting ? (
        <p className="mt-4 rounded-xl border border-fuchsia-300/25 bg-fuchsia-400/10 px-3 py-2 text-xs text-fuchsia-100">
          Drag a rectangle on the preview to mark the foreground area. GrabCut will then cluster
          only the masked pixels.
        </p>
      ) : null}

      {hasSelection ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-200">
          <span>Foreground region selected on the preview.</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onExtractForeground}
              disabled={loading}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-gradient-to-r from-fuchsia-500 to-rose-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:from-fuchsia-400 hover:to-rose-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Pipette aria-hidden="true" className="h-3.5 w-3.5" />
              Extract foreground colors
            </button>
            <button
              type="button"
              onClick={onClearSelection}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-slate-200 transition hover:bg-white/10"
            >
              <X aria-hidden="true" className="h-3.5 w-3.5" />
              Clear selection
            </button>
          </div>
        </div>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-amber-300/25 bg-amber-400/10 px-3 py-2 text-sm text-amber-100"
        >
          {error}
        </p>
      ) : null}

      {result ? (
        <>
          <ul className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {result.colors.map((color) => {
              const isSaved = savedHexes.has(color.hex);
              return (
                <li
                  key={`${color.hex}-${color.percentage}`}
                  data-testid="palette-color-card"
                  data-hex={color.hex}
                  className="rounded-2xl border border-white/10 bg-slate-950/50 p-3.5"
                >
                  <div
                    aria-hidden="true"
                    className="h-16 w-full rounded-xl ring-1 ring-inset ring-white/15"
                    style={{ backgroundColor: color.hex }}
                  />
                  <div className="mt-3 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-sm font-semibold text-white">{color.hex}</p>
                      <p className="font-mono text-xs text-slate-300">
                        {color.percentage.toFixed(1)}%
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-slate-400">
                        {color.nearest_named_color.name} · ΔE{" "}
                        {color.nearest_named_color.delta_e_2000.toFixed(1)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSaveColor(color)}
                      disabled={isSaved}
                      aria-label={isSaved ? `${color.hex} saved` : `Save palette color ${color.hex}`}
                      className={`inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition ${
                        isSaved
                          ? "border-emerald-300/25 bg-emerald-400/10 text-emerald-200"
                          : "border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"
                      } disabled:cursor-default`}
                    >
                      {isSaved ? (
                        <BookmarkCheck aria-hidden="true" className="h-3.5 w-3.5" />
                      ) : (
                        <BookmarkPlus aria-hidden="true" className="h-3.5 w-3.5" />
                      )}
                      {isSaved ? "Saved" : "Save"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-xs text-slate-400">
            {result.used_foreground_mask
              ? `GrabCut mask · ${result.foreground_pixels} foreground pixels · `
              : `${result.sample_pixels} pixels sampled · `}
            {result.processing_ms.toFixed(2)} ms · deterministic k-means in Lab
          </p>
        </>
      ) : !requiresApi && active && !loading && !error ? (
        <div className="mt-5 flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/15 bg-slate-950/30 px-6 py-8 text-center">
          <Layers aria-hidden="true" className="h-6 w-6 text-slate-500" />
          <p className="text-sm font-medium text-slate-200">No palette extracted yet</p>
          <p className="max-w-md text-xs leading-relaxed text-slate-400">
            Press <span className="text-slate-200">Extract palette</span> to cluster the current
            frame into 3–5 dominant colors with pixel percentages.
          </p>
        </div>
      ) : null}
    </section>
  );
}
