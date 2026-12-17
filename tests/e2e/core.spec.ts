import { expect, test } from "@playwright/test";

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
      .not.toBe("rgb(226, 232, 240)");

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
