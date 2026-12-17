"use client";

import { BookmarkCheck, BookmarkPlus, Check, Copy, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { AnalysisResult, Stability } from "@/lib/color";
import type { SamplerPhase } from "@/hooks/use-color-sampler";

interface ColorReadoutProps {
  result: AnalysisResult | null;
  stability: Stability;
  phase: SamplerPhase;
  error: string | null;
  saved: boolean;
  onSave: () => void;
}

const FLAG_LABELS: Record<string, string> = {
  mixed: "Mixed sample",
  too_dark: "Too dark",
  clipped: "Clipped",
  glare: "Possible glare",
  small_sample: "Small sample",
};

export function ColorReadout({
  result,
  stability,
  phase,
  error,
  saved,
  onSave,
}: ColorReadoutProps) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "fallback">("idle");
  const [savedNotice, setSavedNotice] = useState(false);
  const hexRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (copyState === "idle") return;
    const timer = setTimeout(() => setCopyState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [copyState]);

  useEffect(() => {
    if (!savedNotice) return;
    const timer = setTimeout(() => setSavedNotice(false), 2200);
    return () => clearTimeout(timer);
  }, [savedNotice]);

  const copyHex = async () => {
    if (!result) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(result.hex);
        setCopyState("copied");
        return;
      }
      throw new Error("Clipboard unavailable");
    } catch {
      const element = hexRef.current;
      if (element && typeof window !== "undefined" && window.getSelection) {
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(element);
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
      setCopyState("fallback");
    }
  };

  const saveColor = () => {
    if (!result || saved) return;
    onSave();
    setSavedNotice(true);
  };

  const temporalLabel =
    stability === "stable" ? "Stable" : stability === "unstable" ? "Unstable" : "Measuring";
  const flags = result?.quality.flags ?? [];

  const phaseClass =
    phase === "frozen"
      ? "border-sky-300/25 bg-sky-400/15 text-sky-200"
      : phase === "error"
        ? "border-amber-300/25 bg-amber-400/15 text-amber-100"
        : phase === "paused"
          ? "border-white/10 bg-white/5 text-slate-300"
          : phase === "sampling"
            ? "border-emerald-300/25 bg-emerald-400/15 text-emerald-200"
            : "border-white/10 bg-white/5 text-slate-300";

  return (
    <section
      aria-label="Color reading"
      className="relative overflow-hidden rounded-3xl border border-white/10 bg-white/[0.035] p-5 shadow-2xl shadow-black/20 backdrop-blur-xl sm:p-6"
    >
      {result ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-20 h-48 w-48 rounded-full opacity-25 blur-3xl transition-colors duration-500"
          style={{ backgroundColor: result.hex }}
        />
      ) : null}

      <div className="relative flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
          Color reading
        </h2>
        <span
          className={`rounded-full border px-2.5 py-1 text-xs font-medium ${phaseClass}`}
          data-testid="sampling-phase"
        >
          {phase === "frozen"
            ? "Frozen"
            : phase === "error"
              ? "Stale reading"
              : phase === "paused"
                ? "Paused"
                : phase === "sampling"
                  ? "Sampling"
                  : "Idle"}
        </span>
      </div>

      <div
        role="img"
        aria-label={result ? `Color swatch ${result.hex}` : "Color swatch waiting for a sample"}
        data-testid="color-swatch"
        className="relative mt-4 flex h-32 w-full items-center justify-center rounded-2xl ring-1 ring-inset ring-white/15 transition-colors sm:h-36"
        style={{ backgroundColor: result ? result.hex : "#0f172a" }}
      >
        {!result ? (
          <span className="text-sm text-slate-400">Waiting for a valid sample</span>
        ) : null}
      </div>

      <div className="relative mt-5 flex flex-wrap items-center justify-between gap-3">
        <span
          ref={hexRef}
          data-testid="hex-value"
          className="select-all bg-gradient-to-r from-white to-slate-300 bg-clip-text font-mono text-3xl font-bold tracking-tight text-transparent sm:text-4xl"
        >
          {result ? result.hex : "#------"}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={saveColor}
            disabled={!result || saved}
            className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition disabled:cursor-not-allowed ${
              saved
                ? "border border-emerald-300/25 bg-emerald-400/10 text-emerald-200"
                : "border border-fuchsia-300/25 bg-fuchsia-400/10 text-fuchsia-100 hover:bg-fuchsia-400/20 disabled:opacity-40"
            }`}
          >
            {saved ? (
              <BookmarkCheck aria-hidden="true" className="h-4 w-4" />
            ) : (
              <BookmarkPlus aria-hidden="true" className="h-4 w-4" />
            )}
            {saved ? "Saved" : "Save color"}
          </button>
          <button
            type="button"
            onClick={() => void copyHex()}
            disabled={!result}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-sm font-medium text-slate-100 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {copyState === "copied" ? (
              <Check aria-hidden="true" className="h-4 w-4 text-emerald-300" />
            ) : (
              <Copy aria-hidden="true" className="h-4 w-4" />
            )}
            {copyState === "copied" ? "Copied" : "Copy HEX"}
          </button>
        </div>
      </div>

      <div role="status" aria-live="polite" className="relative mt-2 min-h-5 text-sm text-slate-300">
        {copyState === "copied" ? "HEX copied to clipboard." : null}
        {copyState === "fallback"
          ? "Clipboard unavailable — the HEX value is selected, copy it manually."
          : null}
        {savedNotice && saved ? "Color saved to your palette." : null}
      </div>

      <dl className="relative mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-3">
          <dt className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">
            RGB
          </dt>
          <dd className="mt-1 font-mono text-base text-slate-100" data-testid="rgb-value">
            {result ? `${result.rgb.r} ${result.rgb.g} ${result.rgb.b}` : "— — —"}
          </dd>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-3">
          <dt className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">
            HSL
          </dt>
          <dd className="mt-1 font-mono text-base text-slate-100" data-testid="hsl-value">
            {result ? `${result.hsl.h}° ${result.hsl.s}% ${result.hsl.l}%` : "— — —"}
          </dd>
        </div>
      </dl>

      <div className="relative mt-4 space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">
          Sample indicators
        </p>
        <ul className="flex flex-wrap gap-2 text-xs font-medium" data-testid="quality-flags">
          {result ? (
            <li
              className={`rounded-full border px-2.5 py-1 ${
                stability === "stable"
                  ? "border-emerald-300/25 bg-emerald-400/10 text-emerald-200"
                  : stability === "unstable"
                    ? "border-amber-300/25 bg-amber-400/10 text-amber-100"
                    : "border-white/10 bg-white/5 text-slate-300"
              }`}
            >
              {temporalLabel}
            </li>
          ) : null}
          {flags.map((flag) => (
            <li
              key={flag}
              className="inline-flex items-center gap-1 rounded-full border border-amber-300/25 bg-amber-400/10 px-2.5 py-1 text-amber-100"
            >
              <TriangleAlert aria-hidden="true" className="h-3.5 w-3.5" />
              {FLAG_LABELS[flag] ?? flag}
            </li>
          ))}
          {result && flags.length === 0 && stability !== "unstable" ? (
            <li className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-slate-300">
              Uniform patch
            </li>
          ) : null}
        </ul>
        {result?.nearest_named_color ? (
          <p className="text-xs text-slate-300">
            Closest local color name:{" "}
            <span className="font-medium text-white">{result.nearest_named_color.name}</span>{" "}
            <span className="font-mono text-slate-400">
              ({result.nearest_named_color.hex} · ΔE{" "}
              {result.nearest_named_color.delta_e_2000.toFixed(2)})
            </span>
          </p>
        ) : null}
        {result ? (
          <p className="text-xs text-slate-400">
            {result.quality.sample_pixels} pixels · spread {result.quality.spatial_spread} ΔE ·
            heuristic indicators only
          </p>
        ) : null}
      </div>

      {error ? (
        <p
          className="relative mt-4 rounded-xl border border-amber-300/25 bg-amber-400/10 px-3 py-2 text-sm text-amber-100"
          role="alert"
        >
          {error} {result ? "Showing the last valid reading." : ""}
        </p>
      ) : null}

      {phase === "paused" ? (
        <p className="relative mt-3 text-sm text-slate-300">
          Sampling is paused while the tab is hidden. Return to this tab to continue.
        </p>
      ) : null}
    </section>
  );
}
