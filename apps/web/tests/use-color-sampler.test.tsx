import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { analyzeRoi } from "@/lib/api";
import type { AnalysisResult } from "@/lib/color";
import { useColorSampler } from "@/hooks/use-color-sampler";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, analyzeRoi: vi.fn() };
});

const mockedAnalyze = vi.mocked(analyzeRoi);

function makeResult(rgb: { r: number; g: number; b: number }, flags: string[] = []): AnalysisResult {
  return {
    hex: "#000000",
    rgb,
    hsl: { h: 0, s: 0, l: 0 },
    quality: { flags, sample_pixels: 100, spatial_spread: 0 },
    processing_ms: 1,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe("useColorSampler", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockedAnalyze.mockReset();
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps a single request in flight and drops ticks while busy", async () => {
    const pending = deferred<AnalysisResult>();
    mockedAnalyze.mockReturnValue(pending.promise);
    const capture = vi.fn(async () => new Blob(["png"], { type: "image/png" }));

    renderHook(() => useColorSampler({ capture, active: true, sessionKey: "camera:1" }));
    await flush();
    expect(mockedAnalyze).toHaveBeenCalledTimes(1);

    await act(async () => {
      vi.advanceTimersByTime(1000);
      await Promise.resolve();
    });
    expect(mockedAnalyze).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve(makeResult({ r: 59, g: 130, b: 246 }));
      await pending.promise;
    });
    await flush();

    await act(async () => {
      vi.advanceTimersByTime(200);
      await Promise.resolve();
    });
    await flush();
    expect(mockedAnalyze).toHaveBeenCalledTimes(2);
  });

  it("freezes the displayed reading and ignores stale responses", async () => {
    const pending = deferred<AnalysisResult>();
    mockedAnalyze.mockReturnValue(pending.promise);
    const capture = vi.fn(async () => new Blob(["png"], { type: "image/png" }));

    const { result } = renderHook(() =>
      useColorSampler({ capture, active: true, sessionKey: "camera:1" }),
    );
    await flush();

    act(() => result.current.freeze());
    expect(result.current.phase).toBe("frozen");

    await act(async () => {
      pending.resolve(makeResult({ r: 255, g: 0, b: 0 }));
      await pending.promise;
    });
    await flush();
    expect(result.current.result).toBeNull();

    await act(async () => {
      vi.advanceTimersByTime(1000);
      await Promise.resolve();
    });
    expect(mockedAnalyze).toHaveBeenCalledTimes(1);
  });

  it("resets smoothing on resume", async () => {
    mockedAnalyze
      .mockResolvedValueOnce(makeResult({ r: 100, g: 100, b: 100 }))
      .mockResolvedValueOnce(makeResult({ r: 150, g: 100, b: 100 }))
      .mockResolvedValueOnce(makeResult({ r: 150, g: 100, b: 100 }));
    const capture = vi.fn(async () => new Blob(["png"], { type: "image/png" }));

    const { result } = renderHook(() =>
      useColorSampler({ capture, active: true, sessionKey: "camera:1" }),
    );
    await flush();
    expect(result.current.result?.rgb.r).toBe(100);

    await act(async () => {
      vi.advanceTimersByTime(200);
      await Promise.resolve();
    });
    await flush();
    expect(result.current.result?.rgb.r).toBe(118);

    act(() => result.current.freeze());
    act(() => result.current.resume());
    await flush();
    expect(result.current.result?.rgb.r).toBe(150);
    expect(result.current.result?.hex).toBe("#966464");
  });

  it("pauses sampling while the tab is hidden", async () => {
    let visibility = "visible";
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => visibility,
    });
    mockedAnalyze.mockResolvedValue(makeResult({ r: 10, g: 20, b: 30 }));
    const capture = vi.fn(async () => new Blob(["png"], { type: "image/png" }));

    const { result } = renderHook(() =>
      useColorSampler({ capture, active: true, sessionKey: "camera:1" }),
    );
    await flush();
    expect(mockedAnalyze).toHaveBeenCalledTimes(1);

    await act(async () => {
      visibility = "hidden";
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(result.current.phase).toBe("paused");

    await act(async () => {
      vi.advanceTimersByTime(1000);
      await Promise.resolve();
    });
    expect(mockedAnalyze).toHaveBeenCalledTimes(1);
  });

  it("keeps the last valid reading when a request errors", async () => {
    mockedAnalyze
      .mockResolvedValueOnce(makeResult({ r: 12, g: 34, b: 56 }))
      .mockRejectedValueOnce(new Error("Backend offline"));
    const capture = vi.fn(async () => new Blob(["png"], { type: "image/png" }));

    const { result } = renderHook(() =>
      useColorSampler({ capture, active: true, sessionKey: "camera:1" }),
    );
    await flush();
    expect(result.current.result?.hex).toBe("#0C2238");

    await act(async () => {
      vi.advanceTimersByTime(200);
      await Promise.resolve();
    });
    await flush();
    expect(result.current.result?.hex).toBe("#0C2238");
    expect(result.current.error).toBe("Backend offline");
    expect(result.current.phase).toBe("error");
  });

  it("resets state when the session changes", async () => {
    mockedAnalyze.mockResolvedValue(makeResult({ r: 12, g: 34, b: 56 }));
    const capture = vi.fn(async () => new Blob(["png"], { type: "image/png" }));

    const { result, rerender } = renderHook(
      ({ sessionKey }) => useColorSampler({ capture, active: true, sessionKey }),
      { initialProps: { sessionKey: "camera:1" } },
    );
    await flush();
    expect(result.current.result).not.toBeNull();

    rerender({ sessionKey: "camera:2" });
    await flush();
    expect(result.current.result).not.toBeNull();
  });
});
