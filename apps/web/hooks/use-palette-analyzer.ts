"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { analyzePalette, isAbortError } from "@/lib/api";
import type { PaletteResult } from "@/lib/color";
import type { NormalizedRect } from "@/lib/roi";

export interface PaletteAnalyzeOptions {
  k?: number;
  foreground?: boolean;
  rect?: NormalizedRect | null;
}

export interface UsePaletteAnalyzerOptions {
  captureFrame: () => Promise<Blob | null>;
  sessionKey: string | number;
}

export interface UsePaletteAnalyzerResult {
  result: PaletteResult | null;
  loading: boolean;
  error: string | null;
  analyze: (options?: PaletteAnalyzeOptions) => Promise<void>;
  clear: () => void;
}

export function usePaletteAnalyzer(
  options: UsePaletteAnalyzerOptions,
): UsePaletteAnalyzerResult {
  const { captureFrame, sessionKey } = options;
  const captureRef = useRef(captureFrame);
  captureRef.current = captureFrame;

  const generationRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const [result, setResult] = useState<PaletteResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abortInFlight = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  useEffect(() => {
    generationRef.current += 1;
    abortInFlight();
    setResult(null);
    setLoading(false);
    setError(null);
  }, [sessionKey, abortInFlight]);

  const clear = useCallback(() => {
    generationRef.current += 1;
    abortInFlight();
    setResult(null);
    setLoading(false);
    setError(null);
  }, [abortInFlight]);

  const analyze = useCallback(
    async (requestOptions: PaletteAnalyzeOptions = {}) => {
      const generation = generationRef.current + 1;
      generationRef.current = generation;
      abortInFlight();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      setError(null);

      try {
        const blob = await captureRef.current();
        if (!blob) {
          if (generation === generationRef.current) {
            setError("No preview frame is available to analyze.");
            setLoading(false);
          }
          return;
        }
        if (generation !== generationRef.current) return;
        const response = await analyzePalette(blob, {
          ...requestOptions,
          signal: controller.signal,
        });
        if (generation !== generationRef.current) return;
        setResult(response);
        setLoading(false);
      } catch (caught) {
        if (isAbortError(caught)) return;
        if (generation !== generationRef.current) return;
        setError(caught instanceof Error ? caught.message : "Palette analysis failed.");
        setLoading(false);
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [abortInFlight],
  );

  useEffect(() => {
    return () => {
      generationRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  return { result, loading, error, analyze, clear };
}
