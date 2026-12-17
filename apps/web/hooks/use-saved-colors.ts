"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  SAVED_COLORS_KEY,
  addSavedColor,
  loadSavedColors,
  persistSavedColors,
  removeSavedColor,
  type SavedColor,
} from "@/lib/palette";
import type { AnalysisResult } from "@/lib/color";

export interface UseSavedColorsResult {
  colors: SavedColor[];
  hydrated: boolean;
  save: (color: Pick<AnalysisResult, "hex" | "rgb" | "hsl">) => boolean;
  remove: (id: string) => void;
  clear: () => void;
}

function getStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function useSavedColors(): UseSavedColorsResult {
  const [colors, setColors] = useState<SavedColor[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const colorsRef = useRef<SavedColor[]>([]);

  const applyColors = useCallback((next: SavedColor[]) => {
    colorsRef.current = next;
    setColors(next);
  }, []);

  useEffect(() => {
    const loaded = loadSavedColors(getStorage());
    applyColors(loaded);
    setHydrated(true);

    const onStorage = (event: StorageEvent) => {
      if (event.key !== SAVED_COLORS_KEY) return;
      applyColors(loadSavedColors(getStorage()));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [applyColors]);

  const save = useCallback(
    (color: Pick<AnalysisResult, "hex" | "rgb" | "hsl">): boolean => {
      const result = addSavedColor(colorsRef.current, color);
      if (!result.added) return false;
      applyColors(result.colors);
      persistSavedColors(getStorage(), result.colors);
      return true;
    },
    [applyColors],
  );

  const remove = useCallback(
    (id: string) => {
      const next = removeSavedColor(colorsRef.current, id);
      applyColors(next);
      persistSavedColors(getStorage(), next);
    },
    [applyColors],
  );

  const clear = useCallback(() => {
    applyColors([]);
    persistSavedColors(getStorage(), []);
  }, [applyColors]);

  return { colors, hydrated, save, remove, clear };
}
