"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { analyzeRoi, isAbortError } from "@/lib/api";
import {
  ColorSmoother,
  deriveDisplayedResult,
  evaluateStability,
  type AnalysisResult,
  type RGB,
  type Stability,
} from "@/lib/color";

export const SAMPLE_INTERVAL_MS = 200;

export type SamplerPhase = "idle" | "sampling" | "frozen" | "paused" | "error";

export type AnalyzeImageFn = (image: Blob, signal?: AbortSignal) => Promise<AnalysisResult>;

export interface UseColorSamplerOptions {
  capture: () => Promise<Blob | null>;
  active: boolean;
  sessionKey: string | number;
  analyze?: AnalyzeImageFn;
}

export interface UseColorSamplerResult {
  result: AnalysisResult | null;
  rawResult: AnalysisResult | null;
  stability: Stability;
  phase: SamplerPhase;
  error: string | null;
  frozen: boolean;
  freeze: () => void;
  resume: () => void;
}

interface SamplerInternals {
  generation: number;
  busy: boolean;
  abort: AbortController | null;
  smoother: ColorSmoother;
  samples: RGB[];
}

export function useColorSampler(options: UseColorSamplerOptions): UseColorSamplerResult {
  const { capture, active, sessionKey, analyze } = options;
  const captureRef = useRef(capture);
  captureRef.current = capture;
  const analyzeRef = useRef<AnalyzeImageFn>(
    analyze ?? ((image, signal) => analyzeRoi(image, { signal })),
  );
  analyzeRef.current = analyze ?? ((image, signal) => analyzeRoi(image, { signal }));

  const internalsRef = useRef<SamplerInternals>({
    generation: 0,
    busy: false,
    abort: null,
    smoother: new ColorSmoother(),
    samples: [],
  });

  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [rawResult, setRawResult] = useState<AnalysisResult | null>(null);
  const [stability, setStability] = useState<Stability>("unknown");
  const [error, setError] = useState<string | null>(null);
  const [frozen, setFrozen] = useState(false);
  const [hidden, setHidden] = useState(false);

  const abortInFlight = useCallback(() => {
    internalsRef.current.abort?.abort();
    internalsRef.current.abort = null;
    internalsRef.current.busy = false;
  }, []);

  const resetSamplingState = useCallback(() => {
    const internals = internalsRef.current;
    internals.smoother.reset();
    internals.samples = [];
    setStability("unknown");
  }, []);

  useEffect(() => {
    const internals = internalsRef.current;
    internals.generation += 1;
    abortInFlight();
    resetSamplingState();
    setResult(null);
    setRawResult(null);
    setError(null);
    setFrozen(false);
  }, [sessionKey, abortInFlight, resetSamplingState]);

  useEffect(() => {
    const onVisibilityChange = () => {
      const nowHidden = document.visibilityState === "hidden";
      setHidden(nowHidden);
      if (nowHidden) {
        abortInFlight();
      }
    };
    setHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [abortInFlight]);

  const freeze = useCallback(() => {
    const internals = internalsRef.current;
    internals.generation += 1;
    abortInFlight();
    setFrozen(true);
    setError(null);
  }, [abortInFlight]);

  const resume = useCallback(() => {
    const internals = internalsRef.current;
    internals.generation += 1;
    abortInFlight();
    internals.smoother.reset();
    internals.samples = [];
    setStability("unknown");
    setFrozen(false);
    setError(null);
  }, [abortInFlight]);

  useEffect(() => {
    if (!active || frozen || hidden) return;

    let stopped = false;
    let tickTimer: ReturnType<typeof setInterval> | null = null;
    const internals = internalsRef.current;

    const tick = async () => {
      if (stopped || internalsRef.current.busy) return;
      if (document.visibilityState === "hidden") return;

      const generation = internalsRef.current.generation;
      internals.busy = true;
      const controller = new AbortController();
      internals.abort = controller;

      try {
        const blob = await captureRef.current();
        if (!blob) return;
        if (generation !== internalsRef.current.generation) return;

        const response = await analyzeRef.current(blob, controller.signal);
        if (generation !== internalsRef.current.generation) return;

        const step = internals.smoother.next(response.rgb);
        if (step.reset) {
          internals.samples = [];
        }
        internals.samples = [...internals.samples, response.rgb].slice(-5);

        setRawResult(response);
        setResult(
          deriveDisplayedResult(step.rgb, response.quality, response.processing_ms),
        );
        setStability(evaluateStability(internals.samples));
        setError(null);
      } catch (caught) {
        if (isAbortError(caught)) return;
        if (generation !== internalsRef.current.generation) return;
        const message =
          caught instanceof Error ? caught.message : "Color analysis failed. Retrying.";
        setError(message);
      } finally {
        if (internalsRef.current.abort === controller) {
          internalsRef.current.abort = null;
          internals.busy = false;
        }
      }
    };

    void tick();
    tickTimer = setInterval(() => {
      void tick();
    }, SAMPLE_INTERVAL_MS);

    return () => {
      stopped = true;
      if (tickTimer) clearInterval(tickTimer);
      internals.abort?.abort();
      internals.abort = null;
      internals.busy = false;
    };
  }, [active, frozen, hidden, sessionKey]);

  useEffect(() => {
    const internals = internalsRef.current;
    return () => {
      internals.generation += 1;
      internals.abort?.abort();
      internals.abort = null;
      internals.busy = false;
    };
  }, []);

  const phase: SamplerPhase = frozen
    ? "frozen"
    : hidden
      ? "paused"
      : !active
        ? "idle"
        : error
          ? "error"
          : "sampling";

  return {
    result,
    rawResult,
    stability,
    phase,
    error,
    frozen,
    freeze,
    resume,
  };
}
