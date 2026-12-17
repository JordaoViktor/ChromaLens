import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { useSavedColors } from "@/hooks/use-saved-colors";
import { SAVED_COLORS_KEY } from "@/lib/palette";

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

describe("useSavedColors", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("saves, persists and reloads colors from localStorage", () => {
    const { result, unmount } = renderHook(() => useSavedColors());
    expect(result.current.hydrated).toBe(true);

    act(() => {
      expect(result.current.save(blue)).toBe(true);
    });
    expect(result.current.colors.map((entry) => entry.hex)).toEqual(["#3B82F6"]);
    expect(window.localStorage.getItem(SAVED_COLORS_KEY)).toContain("#3B82F6");

    unmount();
    const reloaded = renderHook(() => useSavedColors());
    expect(reloaded.result.current.colors.map((entry) => entry.hex)).toEqual(["#3B82F6"]);
  });

  it("deduplicates, removes and clears entries", () => {
    const { result } = renderHook(() => useSavedColors());
    act(() => {
      result.current.save(blue);
      result.current.save(red);
    });
    act(() => {
      expect(result.current.save(blue)).toBe(false);
    });
    expect(result.current.colors).toHaveLength(2);

    const blueId = result.current.colors.find((entry) => entry.hex === "#3B82F6")?.id;
    expect(blueId).toBeTruthy();
    act(() => {
      result.current.remove(blueId as string);
    });
    expect(result.current.colors.map((entry) => entry.hex)).toEqual(["#FF0000"]);

    act(() => {
      result.current.clear();
    });
    expect(result.current.colors).toEqual([]);
    expect(window.localStorage.getItem(SAVED_COLORS_KEY)).toBe("[]");
  });
});
