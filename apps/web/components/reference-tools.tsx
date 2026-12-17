"use client";

import { FlaskConical, Pin, RotateCcw, X } from "lucide-react";
import { useMemo } from "react";

import {
  deltaE2000,
  rgbToLab,
  type AnalysisResult,
  type GrayReference,
} from "@/lib/color";

interface ReferenceToolsProps {
  result: AnalysisResult | null;
  reference: GrayReference | null;
  onSetReference: () => void;
  onClearReference: () => void;
  pinned: AnalysisResult | null;
  onPin: () => void;
  onClearPin: () => void;
}

function describeDelta(delta: number | null): string {
  if (delta === null) return "Pin a reading to compare.";
  if (delta <= 1) return "Nearly identical";
  if (delta <= 2) return "Barely perceptible difference";
  if (delta <= 10) return "Noticeable difference";
  return "Large difference";
}

export function ReferenceTools({
  result,
  reference,
  onSetReference,
  onClearReference,
  pinned,
  onPin,
  onClearPin,
}: ReferenceToolsProps) {
  const delta = useMemo(() => {
    if (!result || !pinned) return null;
    return deltaE2000(rgbToLab(pinned.rgb), rgbToLab(result.rgb));
  }, [result, pinned]);

  return (
    <section
      aria-label="Calibration and comparison"
      className="rounded-3xl border border-white/10 bg-white/[0.035] p-5 shadow-2xl shadow-black/20 backdrop-blur-xl"
    >
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400/25 to-rose-500/25 text-amber-200 ring-1 ring-white/10">
          <FlaskConical aria-hidden="true" className="h-5 w-5" />
        </span>
        <div>
          <h2 className="text-base font-semibold text-white">Reference &amp; compare</h2>
          <p className="text-xs text-slate-400">
            Gray-reference white balance and ΔE 2000 comparison
          </p>
        </div>
      </div>

      <div className="mt-5 space-y-4">
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-medium text-slate-100">Gray reference</p>
              <p className="text-xs leading-relaxed text-slate-400">
                Uses a neutral sample to neutralize color cast. Heuristic white balance, not a
                calibrated profile.
              </p>
            </div>
            {reference ? (
              <button
                type="button"
                onClick={onClearReference}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10"
              >
                <X aria-hidden="true" className="h-3.5 w-3.5" />
                Clear reference
              </button>
            ) : (
              <button
                type="button"
                onClick={onSetReference}
                disabled={!result}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-amber-300/25 bg-amber-400/10 px-3 py-2 text-xs font-medium text-amber-100 transition hover:bg-amber-400/20 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                Set gray reference
              </button>
            )}
          </div>
          {reference ? (
            <div className="mt-3 flex items-center gap-2 text-xs text-slate-300">
              <span
                aria-hidden="true"
                className="h-5 w-5 rounded-md ring-1 ring-inset ring-white/20"
                style={{ backgroundColor: reference.hex }}
              />
              Applied from raw sample <span className="font-mono text-white">{reference.hex}</span>
            </div>
          ) : null}
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-medium text-slate-100">Pinned comparison</p>
              <p className="text-xs leading-relaxed text-slate-400">
                Compare the live reading with a pinned color using CIEDE2000 (D65).
              </p>
            </div>
            {pinned ? (
              <button
                type="button"
                onClick={onClearPin}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10"
              >
                <X aria-hidden="true" className="h-3.5 w-3.5" />
                Clear pin
              </button>
            ) : (
              <button
                type="button"
                onClick={onPin}
                disabled={!result}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Pin aria-hidden="true" className="h-3.5 w-3.5" />
                Pin reading
              </button>
            )}
          </div>
          {pinned ? (
            <div className="mt-3 flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-7 w-7 rounded-lg ring-1 ring-inset ring-white/20"
                  style={{ backgroundColor: pinned.hex }}
                />
                <div className="text-xs">
                  <p className="font-mono font-semibold text-white">{pinned.hex}</p>
                  <p className="text-slate-400">Pinned</p>
                </div>
              </div>
              <div className="ml-auto text-right">
                <p className="font-mono text-2xl font-bold text-white" data-testid="delta-e-value">
                  {delta === null ? "—" : delta.toFixed(2)}
                </p>
                <p className="text-xs text-slate-400" data-testid="delta-e-label">
                  {describeDelta(delta)}
                </p>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
