import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ColorReadout } from "@/components/color-readout";
import type { AnalysisResult } from "@/lib/color";

const result: AnalysisResult = {
  hex: "#3B82F6",
  rgb: { r: 59, g: 130, b: 246 },
  hsl: { h: 217, s: 91, l: 60 },
  quality: { flags: [], sample_pixels: 16384, spatial_spread: 2.1 },
  processing_ms: 3.8,
};

describe("ColorReadout", () => {
  it("renders HEX, RGB, HSL and copy feedback", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    render(
      <ColorReadout
        result={result}
        stability="stable"
        phase="sampling"
        error={null}
        saved={false}
        onSave={() => {}}
      />,
    );
    expect(screen.getByTestId("hex-value").textContent).toBe("#3B82F6");
    expect(screen.getByTestId("rgb-value").textContent).toBe("59 130 246");
    expect(screen.getByTestId("hsl-value").textContent).toBe("217° 91% 60%");


    fireEvent.click(screen.getByRole("button", { name: /copy hex/i }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("#3B82F6"));
    expect(await screen.findByText("HEX copied to clipboard.")).toBeTruthy();
  });

  it("shows the nearest local named color when provided", () => {
    render(
      <ColorReadout
        result={{
          ...result,
          nearest_named_color: { name: "dodgerblue", hex: "#1E90FF", delta_e_2000: 5.2 },
        }}
        stability="stable"
        phase="sampling"
        error={null}
        saved={false}
        onSave={() => {}}
      />,
    );
    expect(screen.getByText(/dodgerblue/)).toBeTruthy();
  });

  it("offers a selectable fallback when clipboard fails", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn(async () => Promise.reject(new Error("denied"))) },
    });
    render(
      <ColorReadout
        result={result}
        stability="stable"
        phase="sampling"
        error={null}
        saved={false}
        onSave={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /copy hex/i }));
    expect(
      await screen.findByText(/Clipboard unavailable/i),
    ).toBeTruthy();
  });

  it("shows quality flags and stale reading errors", () => {
    render(
      <ColorReadout
        result={{ ...result, quality: { ...result.quality, flags: ["mixed", "too_dark"] } }}
        stability="unstable"
        phase="error"
        error="Backend offline"
        saved={false}
        onSave={() => {}}
      />,
    );
    expect(screen.getByText("Mixed sample")).toBeTruthy();
    expect(screen.getByText("Too dark")).toBeTruthy();
    expect(screen.getByText("Unstable")).toBeTruthy();
    expect(screen.getByText(/Backend offline/)).toBeTruthy();
  });
});

describe("ColorReadout save action", () => {
  it("saves the current color and shows saved state", () => {
    const onSave = vi.fn();
    const { rerender } = render(
      <ColorReadout
        result={result}
        stability="stable"
        phase="sampling"
        error={null}
        saved={false}
        onSave={onSave}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Save color" }));
    expect(onSave).toHaveBeenCalledTimes(1);

    rerender(
      <ColorReadout
        result={result}
        stability="stable"
        phase="sampling"
        error={null}
        saved={true}
        onSave={onSave}
      />,
    );
    const savedButton = screen.getByRole("button", { name: "Saved" });
    expect((savedButton as HTMLButtonElement).disabled).toBe(true);
  });
});
