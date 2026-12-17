import { describe, expect, it, vi } from "vitest";

import { AnalyzeApiError, analyzePalette, analyzeRoi } from "@/lib/api";

const validPayload = {
  hex: "#3B82F6",
  rgb: { r: 59, g: 130, b: 246 },
  hsl: { h: 217, s: 91, l: 60 },
  quality: { flags: [], sample_pixels: 100, spatial_spread: 0 },
  processing_ms: 2.1,
};

describe("analyzeRoi", () => {
  it("posts the ROI to the same-origin endpoint", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(validPayload), { status: 200 }));
    const blob = new Blob(["png"], { type: "image/png" });
    const result = await analyzeRoi(blob, { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result.hex).toBe("#3B82F6");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/v1/color/analyze");
    expect(init.method).toBe("POST");
    expect(init.body).toBeInstanceOf(FormData);
  });

  it("maps API error payloads", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ error: { code: "image_too_large", message: "Too big" } }),
          { status: 413 },
        ),
    );
    await expect(
      analyzeRoi(new Blob(["x"]), { fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).rejects.toMatchObject({ code: "image_too_large", status: 413, message: "Too big" });
  });

  it("rejects malformed responses", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ nope: true }), { status: 200 }));
    await expect(
      analyzeRoi(new Blob(["x"]), { fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).rejects.toBeInstanceOf(AnalyzeApiError);
  });

  it("times out long requests", async () => {
    const fetchImpl = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const error = new Error("aborted");
            error.name = "AbortError";
            reject(error);
          });
        }),
    );
    await expect(
      analyzeRoi(new Blob(["x"]), {
        timeoutMs: 10,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: "timeout" });
  });
});


describe("analyzePalette", () => {
  const palettePayload = {
    colors: [
      {
        hex: "#FF0000",
        rgb: { r: 255, g: 0, b: 0 },
        hsl: { h: 0, s: 100, l: 50 },
        percentage: 50,
        nearest_named_color: { name: "red", hex: "#FF0000", delta_e_2000: 0 },
      },
    ],
    sample_pixels: 100,
    used_foreground_mask: false,
    foreground_pixels: 0,
    processing_ms: 2,
  };

  it("posts k, foreground and rect fields", async () => {
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify(palettePayload), { status: 200 }),
    );
    const result = await analyzePalette(new Blob(["x"]), {
      k: 4,
      foreground: true,
      rect: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result.colors).toHaveLength(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/v1/color/palette");
    const form = init.body as FormData;
    expect(form.get("k")).toBe("4");
    expect(form.get("foreground")).toBe("true");
    expect(String(form.get("rect"))).toBe("0.10000,0.20000,0.30000,0.40000");
  });

  it("omits foreground fields for normal palette analysis", async () => {
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify(palettePayload), { status: 200 }),
    );
    await analyzePalette(new Blob(["x"]), {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    const form = init.body as FormData;
    expect(form.get("k")).toBe("3");
    expect(form.get("foreground")).toBeNull();
    expect(form.get("rect")).toBeNull();
  });

  it("rejects malformed palette responses", async () => {
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ colors: "nope" }), { status: 200 }),
    );
    await expect(
      analyzePalette(new Blob(["x"]), { fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).rejects.toBeInstanceOf(AnalyzeApiError);
  });
});
