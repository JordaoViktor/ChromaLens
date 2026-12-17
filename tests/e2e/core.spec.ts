import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test.describe("ChromaLens core flow", () => {
  test("enable camera -> swatch -> freeze -> copy -> resume -> stop", async ({ page }) => {
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "Point your camera at a surface" })).toBeVisible();
    await page.getByRole("button", { name: "Enable camera" }).click();

    await expect(page.getByTestId("reticle")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("sampling-phase")).toHaveText("Sampling");

    const hex = page.getByTestId("hex-value");
    await expect(hex).not.toHaveText("#------", { timeout: 15_000 });
    const firstHex = (await hex.textContent()) ?? "";
    expect(firstHex).toMatch(/^#[0-9A-F]{6}$/);

    await expect
      .poll(() =>
        page
          .getByTestId("color-swatch")
          .evaluate((element) => getComputedStyle(element).backgroundColor),
      )
      .not.toBe("rgb(15, 23, 42)");

    await page.getByRole("button", { name: "Freeze color" }).click();
    await expect(page.getByTestId("sampling-phase")).toHaveText("Frozen");
    const frozenHex = (await hex.textContent()) ?? "";
    await page.waitForTimeout(600);
    await expect(hex).toHaveText(frozenHex);

    await page.getByRole("button", { name: "Copy HEX" }).click();
    await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard).toBe(frozenHex);

    await page.getByRole("button", { name: "Resume" }).click();
    await expect(page.getByTestId("sampling-phase")).toHaveText("Sampling");

    await page.getByRole("button", { name: "Stop camera" }).click();
    await expect(page.getByTestId("sampling-phase")).toHaveText("Idle");
    await expect(page.getByRole("button", { name: "Enable camera" })).toBeVisible();
  });

  test("mobile layout stacks preview above readout without horizontal overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    const preview = await page.getByTestId("preview").boundingBox();
    const readout = await page.getByRole("region", { name: "Color reading" }).boundingBox();
    expect(preview).not.toBeNull();
    expect(readout).not.toBeNull();
    if (preview && readout) {
      expect(readout.y).toBeGreaterThanOrEqual(preview.y + preview.height - 1);
    }

    await page.getByRole("button", { name: "Enable camera" }).click();
    await expect(page.getByTestId("reticle")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("hex-value")).not.toHaveText("#------", { timeout: 15_000 });
  });
});

test.describe("ChromaLens image upload fallback", () => {
  test("samples the center of a local image", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("image-upload-input").setInputFiles(
      __dirname + "/fixtures/blue-roi.png",
    );

    await expect(page.getByTestId("uploaded-preview")).toBeVisible();
    await expect(page.getByTestId("reticle")).toBeVisible();
    await expect(page.getByTestId("hex-value")).toHaveText("#3B82F6");
    await expect(page.getByTestId("rgb-value")).toHaveText("59 130 246");
    await expect(page.getByTestId("hsl-value")).toHaveText("217° 91% 60%");
    await expect(page.getByRole("button", { name: "Use camera instead" })).toBeVisible();

    await page.getByRole("button", { name: "Use camera instead" }).click();
    await expect(page.getByRole("button", { name: "Enable camera" })).toBeVisible();
  });
});

test.describe("ChromaLens saved palette", () => {
  test("saves, persists, exports, copies and removes colors", async ({ page }) => {
    const fixture = __dirname + "/fixtures/blue-roi.png";
    await page.goto("/");
    await page.getByTestId("image-upload-input").setInputFiles(fixture);
    await expect(page.getByTestId("hex-value")).toHaveText("#3B82F6");

    await page.getByRole("button", { name: "Save color" }).click();
    await expect(page.getByRole("button", { name: "Saved" })).toBeDisabled();
    await expect(page.getByText("Color saved to your palette.")).toBeVisible();

    const card = page.locator('[data-testid="saved-color-card"][data-hex="#3B82F6"]');
    await expect(card).toBeVisible();

    const stored = await page.evaluate(() =>
      localStorage.getItem("chromalens.saved-colors.v1"),
    );
    expect(stored).toContain("#3B82F6");
    expect(stored).not.toContain("image");

    const [jsonDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Export JSON" }).click(),
    ]);
    expect(jsonDownload.suggestedFilename()).toBe("chromalens-palette.json");
    const jsonContent = await readFile(await jsonDownload.path(), "utf8");
    expect(JSON.parse(jsonContent)).toEqual([
      { hex: "#3B82F6", rgb: { r: 59, g: 130, b: 246 }, hsl: { h: 217, s: 91, l: 60 } },
    ]);

    const [cssDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Export CSS" }).click(),
    ]);
    expect(cssDownload.suggestedFilename()).toBe("chromalens-palette.css");
    const cssContent = await readFile(await cssDownload.path(), "utf8");
    expect(cssContent).toContain("--chromalens-color-1: #3B82F6;");

    const [pngDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Export PNG" }).click(),
    ]);
    expect(pngDownload.suggestedFilename()).toBe("chromalens-palette.png");
    const pngBuffer = await readFile(await pngDownload.path());
    expect([...pngBuffer.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(pngBuffer.readUInt32BE(16)).toBe(1200);
    expect(pngBuffer.readUInt32BE(20)).toBeGreaterThan(300);

    await page.reload();
    await expect(card).toBeVisible();

    await page.getByRole("button", { name: "Copy #3B82F6" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("#3B82F6");

    await page.getByRole("button", { name: "Remove #3B82F6" }).click();
    await expect(card).toHaveCount(0);
    await expect(page.getByText("No saved colors yet")).toBeVisible();

    await page.getByTestId("image-upload-input").setInputFiles(fixture);
    await expect(page.getByTestId("hex-value")).toHaveText("#3B82F6");
    await page.getByRole("button", { name: "Save color" }).click();
    await expect(card).toBeVisible();
    await page.getByRole("button", { name: "Clear all" }).click();
    await expect(card).toHaveCount(0);
    await page.reload();
    await expect(page.getByText("No saved colors yet")).toBeVisible();
  });
});

async function contentRect(
  page: import("@playwright/test").Page,
  mediaWidth: number,
  mediaHeight: number,
) {
  await page.getByTestId("preview").scrollIntoViewIfNeeded();
  const box = await page.getByTestId("preview").boundingBox();
  if (!box) throw new Error("Preview is not visible");
  const scale = Math.min(box.width / mediaWidth, box.height / mediaHeight);
  const width = mediaWidth * scale;
  const height = mediaHeight * scale;
  return {
    left: box.x + (box.width - width) / 2,
    top: box.y + (box.height - height) / 2,
    width,
    height,
  };
}

function parseHex(hex: string): { r: number; g: number; b: number } {
  return {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
  };
}

test.describe("ChromaLens Phase 2", () => {
  test("tap-to-sample maps the reticle and compares pinned colors with Delta E 2000", async ({
    page,
  }) => {
    const fixture = __dirname + "/fixtures/three-bands.png";
    await page.goto("/");
    await page.getByTestId("image-upload-input").setInputFiles(fixture);
    await expect(page.getByTestId("hex-value")).toHaveText("#00FF00");

    await page.getByRole("button", { name: "Pin reading" }).click();
    await expect(page.getByTestId("delta-e-value")).toHaveText("0.00");

    await page.getByRole("button", { name: "Tap to sample" }).click();
    await expect(page.getByText("Tap the preview to sample a point")).toBeVisible();
    const rect = await contentRect(page, 180, 90);

    const redX = rect.left + rect.width * 0.15;
    const midY = rect.top + rect.height * 0.5;
    await page.mouse.click(redX, midY);
    await expect(page.getByTestId("hex-value")).toHaveText("#FF0000", { timeout: 15_000 });
    await expect(page.getByText("Sampling the tapped point")).toBeVisible();
    await expect(page.getByTestId("delta-e-label")).toHaveText("Large difference");
    const delta = Number(await page.getByTestId("delta-e-value").textContent());
    expect(delta).toBeGreaterThan(50);

    const reticle = await page.getByTestId("reticle").boundingBox();
    expect(reticle).not.toBeNull();
    if (reticle) {
      expect(Math.abs(reticle.x + reticle.width / 2 - redX)).toBeLessThan(12);
      expect(Math.abs(reticle.y + reticle.height / 2 - midY)).toBeLessThan(12);
    }

    await page.mouse.click(rect.left + rect.width * 0.85, midY);
    await expect(page.getByTestId("hex-value")).toHaveText("#0000FF", { timeout: 15_000 });

    await page.getByRole("button", { name: "Center", exact: true }).click();
    await expect(page.getByTestId("hex-value")).toHaveText("#00FF00", { timeout: 15_000 });
  });

  test("dominant palette extraction and GrabCut foreground selection", async ({ page }) => {
    const fixture = __dirname + "/fixtures/three-bands.png";
    await page.goto("/");
    await page.getByTestId("image-upload-input").setInputFiles(fixture);
    await expect(page.getByTestId("hex-value")).toHaveText("#00FF00");

    await page.getByRole("button", { name: "Palette size 3" }).click();
    await page.getByRole("button", { name: /extract palette/i }).click();
    await expect(page.getByTestId("palette-color-card")).toHaveCount(3, { timeout: 15_000 });
    await expect(page.getByTestId("dominant-palette")).toContainText("%");
    await expect(page.getByTestId("dominant-palette")).toContainText("pixels sampled");

    const saveButton = page.getByRole("button", { name: /^Save palette color #/ }).first();
    await saveButton.click();
    await expect(page.getByTestId("saved-color-card")).toHaveCount(1);

    await page.getByRole("button", { name: "Select foreground region" }).click();
    await expect(page.getByText(/Drag a rectangle on the preview/)).toBeVisible();
    const rect = await contentRect(page, 180, 90);
    await page.mouse.move(rect.left + rect.width * 0.06, rect.top + rect.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(rect.left + rect.width * 0.28, rect.top + rect.height * 0.75, {
      steps: 8,
    });
    await page.mouse.up();
    await expect(page.getByTestId("foreground-selection")).toBeVisible();

    await page.getByRole("button", { name: /extract foreground colors/i }).click();
    await expect(page.getByText(/GrabCut mask/)).toBeVisible({ timeout: 15_000 });
    const firstCard = page.getByTestId("palette-color-card").first();
    const firstHex = (await firstCard.getAttribute("data-hex")) ?? "#000000";
    const rgb = parseHex(firstHex);
    expect(rgb.r).toBeGreaterThan(180);
    expect(rgb.g).toBeLessThan(100);
    expect(rgb.b).toBeLessThan(100);
  });

  test("gray reference calibration neutralizes and restores the reading", async ({ page }) => {
    const fixture = __dirname + "/fixtures/blue-roi.png";
    await page.goto("/");
    await page.getByTestId("image-upload-input").setInputFiles(fixture);
    await expect(page.getByTestId("hex-value")).toHaveText("#3B82F6");

    await page.getByRole("button", { name: /set gray reference/i }).click();
    await expect(page.getByTestId("hex-value")).toHaveText("#919191");
    await expect(page.getByText(/Applied from raw sample/)).toBeVisible();
    const stored = await page.evaluate(() =>
      localStorage.getItem("chromalens.gray-reference.v1"),
    );
    expect(stored).toContain("59");

    await page.getByRole("button", { name: /clear reference/i }).click();
    await expect(page.getByTestId("hex-value")).toHaveText("#3B82F6");
    expect(
      await page.evaluate(() => localStorage.getItem("chromalens.gray-reference.v1")),
    ).toBeNull();
  });
});

test.describe("ChromaLens PWA shell", () => {
  test("serves a manifest, registers the service worker and caches static assets only", async ({
    page,
  }) => {
    await page.goto("/");

    const manifestHref = await page.locator('link[rel="manifest"]').getAttribute("href");
    expect(manifestHref).toBeTruthy();
    const manifestResponse = await page.request.get(manifestHref ?? "/manifest.webmanifest");
    expect(manifestResponse.ok()).toBe(true);
    const manifest = await manifestResponse.json();
    expect(manifest.name).toContain("ChromaLens");
    expect(manifest.display).toBe("standalone");
    expect(manifest.icons.length).toBeGreaterThanOrEqual(3);
    expect(manifest.icons.some((icon: { sizes: string }) => icon.sizes === "512x512")).toBe(true);

    const iconResponse = await page.request.get("/icons/icon-512.png");
    expect(iconResponse.ok()).toBe(true);
    expect(iconResponse.headers()["content-type"]).toContain("image/png");

    const scriptUrl = await page.evaluate(async () => {
      if (!("serviceWorker" in navigator)) return null;
      const registration = await navigator.serviceWorker.ready;
      return registration.active?.scriptURL ?? null;
    });
    expect(scriptUrl).toContain("/sw.js");

    const cacheNames = await page.evaluate(async () => caches.keys());
    expect(cacheNames).toContain("chromalens-shell-v1");
    const staticCacheEntries = await page.evaluate(async () => {
      const cache = await caches.open("chromalens-static-v1");
      return (await cache.keys()).map((request) => new URL(request.url).pathname);
    });
    expect(
      staticCacheEntries.every(
        (pathname) => !pathname.startsWith("/api/") && pathname !== "/api/v1/color/analyze",
      ),
    ).toBe(true);
  });
});

test.describe("ChromaLens on-device engine", () => {
  test("samples locally without API requests and works offline", async ({ page, context }) => {
    const blueFixture = __dirname + "/fixtures/blue-roi.png";
    const bandsFixture = __dirname + "/fixtures/three-bands.png";
    const analyzeRequests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/api/v1/color/")) analyzeRequests.push(request.url());
    });

    await page.goto("/");
    await page.getByTestId("image-upload-input").setInputFiles(blueFixture);
    await expect(page.getByTestId("hex-value")).toHaveText("#3B82F6");

    await page.getByRole("button", { name: "On-device" }).click();
    await expect(page.getByTestId("hex-value")).toHaveText("#3B82F6");
    await expect(page.getByText(/require the Local API/i)).toBeVisible();
    expect(
      (await page.getByRole("button", { name: /extract palette/i }).isDisabled()),
    ).toBe(true);

    const requestsBefore = analyzeRequests.length;
    await page.waitForTimeout(600);
    expect(analyzeRequests.length).toBe(requestsBefore);

    await context.setOffline(true);
    await page.getByRole("button", { name: "Use camera instead" }).click();
    await page.getByTestId("image-upload-input").setInputFiles(bandsFixture);
    await expect(page.getByTestId("hex-value")).toHaveText("#00FF00", { timeout: 15_000 });

    await page.getByRole("button", { name: "Tap to sample" }).click();
    const rect = await contentRect(page, 180, 90);
    await page.mouse.click(rect.left + rect.width * 0.15, rect.top + rect.height * 0.5);
    await expect(page.getByTestId("hex-value")).toHaveText("#FF0000", { timeout: 15_000 });
    expect(analyzeRequests.length).toBe(requestsBefore);
    await context.setOffline(false);
  });
});
