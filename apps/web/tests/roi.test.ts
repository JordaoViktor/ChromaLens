import { describe, expect, it } from "vitest";

import {
  centerSquareCrop,
  centerSquareCropAt,
  computeContainedRect,
  computeNormalizedRectDisplayRect,
  computeRoiDisplayRect,
  computeRoiDisplayRectAt,
  normalizeClientPoint,
  normalizeRectBetween,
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


describe("tap-to-sample ROI mapping", () => {
  it("centers the crop on the tapped point and clamps to edges", () => {
    expect(centerSquareCropAt(180, 90, 27, 45)).toEqual({ sx: 22, sy: 40, size: 11 });
    expect(centerSquareCropAt(180, 90, 2, 45)).toEqual({ sx: 0, sy: 40, size: 11 });
    expect(centerSquareCropAt(180, 90, 178, 45)).toEqual({ sx: 169, sy: 40, size: 11 });
  });

  it("maps the reticle display rect to the tapped point", () => {
    const content = { left: 10, top: 20, width: 720, height: 360 };
    const centered = computeRoiDisplayRectAt(content, 180, 90, { x: 0.5, y: 0.5 });
    expect(centered.left + centered.width / 2).toBeCloseTo(372);
    expect(centered.top + centered.height / 2).toBeCloseTo(202);

    const left = computeRoiDisplayRectAt(content, 180, 90, { x: 0.15, y: 0.5 });
    expect(left.left + left.width / 2).toBeCloseTo(120);
    expect(left.width).toBeCloseTo((11 / 180) * 720);
  });

  it("normalizes client coordinates only inside the contained media", () => {
    const content = { left: 50, top: 25, width: 400, height: 200 };
    const preview = { left: 10, top: 15 };
    const inside = normalizeClientPoint(preview, content, 10 + 50 + 100, 15 + 25 + 100, 800, 400);
    expect(inside).toEqual({ x: 0.25, y: 0.5 });
    expect(normalizeClientPoint(preview, content, 0, 0, 800, 400)).toBeNull();
  });

  it("builds normalized rectangles from drag points", () => {
    const rect = normalizeRectBetween({ x: 0.6, y: 0.8 }, { x: 0.1, y: 0.2 });
    expect(rect.x).toBeCloseTo(0.1);
    expect(rect.y).toBeCloseTo(0.2);
    expect(rect.width).toBeCloseTo(0.5);
    expect(rect.height).toBeCloseTo(0.6);
    const display = computeNormalizedRectDisplayRect(
      { left: 10, top: 20, width: 200, height: 100 },
      { x: 0.25, y: 0.5, width: 0.5, height: 0.25 },
    );
    expect(display).toEqual({ left: 60, top: 70, width: 100, height: 25 });
  });
});
