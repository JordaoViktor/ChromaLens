import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DominantPalette } from "@/components/dominant-palette";
import type { PaletteResult } from "@/lib/color";

const paletteResult: PaletteResult = {
  colors: [
    {
      hex: "#FF0000",
      rgb: { r: 255, g: 0, b: 0 },
      hsl: { h: 0, s: 100, l: 50 },
      percentage: 60.5,
      nearest_named_color: { name: "red", hex: "#FF0000", delta_e_2000: 0 },
    },
    {
      hex: "#0000FF",
      rgb: { r: 0, g: 0, b: 255 },
      hsl: { h: 240, s: 100, l: 50 },
      percentage: 39.5,
      nearest_named_color: { name: "blue", hex: "#0000FF", delta_e_2000: 0 },
    },
  ],
  sample_pixels: 500,
  used_foreground_mask: false,
  foreground_pixels: 0,
  processing_ms: 3.2,
};

function renderPalette(overrides: Partial<React.ComponentProps<typeof DominantPalette>> = {}) {
  const props: React.ComponentProps<typeof DominantPalette> = {
    active: true,
    requiresApi: false,
    result: paletteResult,
    loading: false,
    error: null,
    k: 3,
    onKChange: vi.fn(),
    onAnalyze: vi.fn(),
    selecting: false,
    onToggleSelecting: vi.fn(),
    selectionRect: null,
    onClearSelection: vi.fn(),
    onExtractForeground: vi.fn(),
    savedHexes: new Set<string>(),
    onSaveColor: vi.fn(),
    ...overrides,
  };
  render(<DominantPalette {...props} />);
  return props;
}

describe("DominantPalette", () => {
  it("renders swatches, percentages, names and saves a color", () => {
    const props = renderPalette();
    const cards = screen.getAllByTestId("palette-color-card");
    expect(cards).toHaveLength(2);
    expect(screen.getByText("60.5%")).toBeTruthy();
    expect(screen.getByText(/red · ΔE 0.0/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save palette color #FF0000" }));
    expect(props.onSaveColor).toHaveBeenCalledWith(paletteResult.colors[0]);
  });

  it("changes palette size and extracts", () => {
    const props = renderPalette();
    fireEvent.click(screen.getByRole("button", { name: "Palette size 4" }));
    expect(props.onKChange).toHaveBeenCalledWith(4);
    fireEvent.click(screen.getByRole("button", { name: /extract palette/i }));
    expect(props.onAnalyze).toHaveBeenCalledTimes(1);
  });

  it("shows saved state and foreground controls", () => {
    const props = renderPalette({
      savedHexes: new Set(["#FF0000"]),
      selectionRect: { x: 0.1, y: 0.1, width: 0.3, height: 0.3 },
    });
    expect((screen.getByRole("button", { name: "#FF0000 saved" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /extract foreground colors/i }));
    expect(props.onExtractForeground).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /clear selection/i }));
    expect(props.onClearSelection).toHaveBeenCalledTimes(1);
  });

  it("disables extraction when inactive and shows errors", () => {
    renderPalette({ active: false, result: null, error: "Backend offline" });
    expect((screen.getByRole("button", { name: /extract palette/i }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: /select foreground region/i }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toContain("Backend offline");
  });

  it("requires the Local API engine for palette and GrabCut", () => {
    renderPalette({ active: false, requiresApi: true, result: null });
    expect((screen.getByRole("button", { name: /extract palette/i }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/require the/i).textContent).toContain("Local API");
  });
});
