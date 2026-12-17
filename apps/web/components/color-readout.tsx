"use client";

import { Check, Copy, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { AnalysisResult, Stability } from "@/lib/color";
import type { SamplerPhase } from "@/hooks/use-color-sampler";

interface ColorReadoutProps {
  result: AnalysisResult | null;
  stability: Stability;
  phase: SamplerPhase;
  error: string | null;
}

const FLAG_LABELS: Record<string, string> = {
  mixed: "Mixed sample",
  too_dark: "Too dark",
  clipped: "Clipped",
  glare: "Possible glare",
  small_sample: "Small sample",
};

export function ColorReadout({ result, stability, phase, error }: ColorReadoutProps) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "fallback">("idle");
  const hexRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (copyState === "idle") return;
    const timer = setTimeout(() => setCopyState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [copyState]);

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

  const temporalLabel =
    stability === "stable" ? "Stable" : stability === "unstable" ? "Unstable" : "Measuring";
  const flags = result?.quality.flags ?? [];

  return (
    <section
      aria-label="Color reading"
      className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Color reading
        </h2>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-medium ${
            phase === "frozen"
              ? "bg-sky-100 text-sky-800"
              : phase === "error"
                ? "bg-amber-100 text-amber-900"
                : phase === "paused"
                  ? "bg-slate-200 text-slate-700"
                  : "bg-emerald-100 text-emerald-800"
          }`}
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
        className="flex h-28 w-full items-center justify-center rounded-xl border border-slate-200 transition-colors"
        style={{ backgroundColor: result ? result.hex : "#e2e8f0" }}
      >
        {!result ? (
          <span className="text-sm text-slate-500">Waiting for a valid sample</span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <span
          ref={hexRef}
          data-testid="hex-value"
          className="select-all font-mono text-3xl font-bold tracking-tight text-slate-900"
        >
          {result ? result.hex : "#------"}
        </span>
        <button
          type="button"
          onClick={() => void copyHex()}
          disabled={!result}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {copyState === "copied" ? (
            <Check aria-hidden="true" className="h-4 w-4 text-emerald-600" />
          ) : (
            <Copy aria-hidden="true" className="h-4 w-4" />
          )}
          {copyState === "copied" ? "Copied" : "Copy HEX"}
        </button>
      </div>

      <div role="status" aria-live="polite" className="min-h-5 text-sm text-slate-600">
        {copyState === "copied" ? "HEX copied to clipboard." : null}
        {copyState === "fallback"
          ? "Clipboard unavailable — the HEX value is selected, copy it manually."
          : null}
      </div>

      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-slate-50 px-3.5 py-3">
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">RGB</dt>
          <dd className="mt-1 font-mono text-base text-slate-900" data-testid="rgb-value">
            {result ? `${result.rgb.r} ${result.rgb.g} ${result.rgb.b}` : "— — —"}
          </dd>
        </div>
        <div className="rounded-xl bg-slate-50 px-3.5 py-3">
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">HSL</dt>
          <dd className="mt-1 font-mono text-base text-slate-900" data-testid="hsl-value">
            {result ? `${result.hsl.h}° ${result.hsl.s}% ${result.hsl.l}%` : "— — —"}
          </dd>
        </div>
      </dl>

      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Sample indicators
        </p>
        <ul className="flex flex-wrap gap-2 text-xs font-medium" data-testid="quality-flags">
          {result ? (
            <li
              className={`rounded-full px-2.5 py-1 ${
                stability === "stable"
                  ? "bg-emerald-100 text-emerald-800"
                  : stability === "unstable"
                    ? "bg-amber-100 text-amber-900"
                    : "bg-slate-100 text-slate-700"
              }`}
            >
              {temporalLabel}
            </li>
          ) : null}
          {flags.map((flag) => (
            <li
              key={flag}
              className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-amber-900"
            >
              <TriangleAlert aria-hidden="true" className="h-3.5 w-3.5" />
              {FLAG_LABELS[flag] ?? flag}
            </li>
          ))}
          {result && flags.length === 0 && stability !== "unstable" ? (
            <li className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
              Uniform patch
            </li>
          ) : null}
        </ul>
        {result ? (
          <p className="text-xs text-slate-500">
            {result.quality.sample_pixels} pixels · spread {result.quality.spatial_spread} ΔE ·
            heuristic indicators only
          </p>
        ) : null}
      </div>

      {error ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" role="alert">
          {error} {result ? "Showing the last valid reading." : ""}
        </p>
      ) : null}

      {phase === "paused" ? (
        <p className="text-sm text-slate-600">
          Sampling is paused while the tab is hidden. Return to this tab to continue.
        </p>
      ) : null}
    </section>
  );
}
