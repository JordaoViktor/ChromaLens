import { describe, expect, it } from "vitest";

import {
  centerSquareCrop,
  computeContainedRect,
  computeRoiDisplayRect,
  roiTargetSize,
} from "@/lib/roi";

describe("ROI crop mapping", () => {
  it("crops a centered square from landscape video", () => {
    expect(centerSquareCrop(1280, 720)).toEqual({ sx: 597, sy: 317, size: 86 });
  });

  it("crops a centered square from portrait video", () => {
    expect(centerSquareCrop(720, 1280)).toEqual({ sx: 317, sy: 597, size: 86 });
  });

  it("clamps crop size for tiny inputs", () => {
    expect(centerSquareCrop(1, 1)).toEqual({ sx: 0, sy: 0, size: 1 });
  });

  it("caps upload target at 128 px", () => {
    expect(roiTargetSize(40)).toBe(40);
    expect(roiTargetSize(400)).toBe(128);
  });
});

describe("object-fit contain mapping", () => {
  it("letterboxes landscape content in a wide container", () => {
    expect(computeContainedRect(800, 600, 1280, 720)).toEqual({
      left: 0,
      top: 75,
      width: 800,
      height: 450,
    });
  });

  it("pillarboxes landscape content in a square container", () => {
    expect(computeContainedRect(600, 600, 1280, 720)).toEqual({
      left: 0,
      top: 131.25,
      width: 600,
      height: 337.5,
    });
  });

  it("maps the reticle onto portrait contained media", () => {
    const contained = computeContainedRect(600, 800, 720, 1280);
    expect(contained).toEqual({ left: 75, top: 0, width: 450, height: 800 });
    const roi = computeRoiDisplayRect(contained, 720, 1280);
    expect(roi.width).toBeCloseTo(53.75);
    expect(roi.height).toBeCloseTo(53.75);
    expect(roi.left + roi.width / 2).toBeCloseTo(75 + 450 / 2);
    expect(roi.top + roi.height / 2).toBeCloseTo(400);
  });

  it("returns zero rects for missing dimensions", () => {
    expect(computeContainedRect(0, 0, 1280, 720)).toEqual({
      left: 0,
      top: 0,
      width: 0,
      height: 0,
    });
    expect(computeRoiDisplayRect({ left: 0, top: 0, width: 0, height: 0 }, 1280, 720).width).toBe(0);
  });
});
