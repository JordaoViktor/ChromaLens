import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ReferenceTools } from "@/components/reference-tools";
import type { AnalysisResult } from "@/lib/color";

const green: AnalysisResult = {
  hex: "#00FF00",
  rgb: { r: 0, g: 255, b: 0 },
  hsl: { h: 120, s: 100, l: 50 },
  quality: { flags: [], sample_pixels: 100, spatial_spread: 0 },
  processing_ms: 1,
};

const red: AnalysisResult = {
  ...green,
  hex: "#FF0000",
  rgb: { r: 255, g: 0, b: 0 },
  hsl: { h: 0, s: 100, l: 50 },
};

describe("ReferenceTools", () => {
  it("sets and clears the gray reference", () => {
    const onSet = vi.fn();
    const onClear = vi.fn();
    const { rerender } = render(
      <ReferenceTools
        result={green}
        reference={null}
        onSetReference={onSet}
        onClearReference={onClear}
        pinned={null}
        onPin={() => {}}
        onClearPin={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /set gray reference/i }));
    expect(onSet).toHaveBeenCalledTimes(1);

    rerender(
      <ReferenceTools
        result={green}
        reference={{ hex: "#808080", rgb: { r: 128, g: 128, b: 128 } }}
        onSetReference={onSet}
        onClearReference={onClear}
        pinned={null}
        onPin={() => {}}
        onClearPin={() => {}}
      />,
    );
    expect(screen.getByText("#808080")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /clear reference/i }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it("pins a reading and shows CIEDE2000 difference", () => {
    const onPin = vi.fn();
    const onClearPin = vi.fn();
    const { rerender } = render(
      <ReferenceTools
        result={green}
        reference={null}
        onSetReference={() => {}}
        onClearReference={() => {}}
        pinned={null}
        onPin={onPin}
        onClearPin={onClearPin}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /pin reading/i }));
    expect(onPin).toHaveBeenCalledTimes(1);

    rerender(
      <ReferenceTools
        result={red}
        reference={null}
        onSetReference={() => {}}
        onClearReference={() => {}}
        pinned={green}
        onPin={onPin}
        onClearPin={onClearPin}
      />,
    );
    const value = Number(screen.getByTestId("delta-e-value").textContent);
    expect(value).toBeGreaterThan(50);
    expect(screen.getByTestId("delta-e-label").textContent).toBe("Large difference");
    fireEvent.click(screen.getByRole("button", { name: /clear pin/i }));
    expect(onClearPin).toHaveBeenCalledTimes(1);
  });
});
