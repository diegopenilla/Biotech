import { expect, test } from "@playwright/test";
import { openView, screenshotPng } from "./helpers";

/** The studies strip under the specimen shows each view's whole name, wrapped, never cut short. */

const SIZES = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "phone", width: 390, height: 844 },
];

for (const lang of ["en", "de", "xx"]) {
  for (const size of SIZES) {
    test(`long view names fit the studies strip (${lang}, ${size.width} px)`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      // The longest view names in every language ("Slice through the upper active sites").
      await openView(page, `entry=aspartate-transcarbamoylase&lang=${lang}`);
      const names = page.locator(".orbit-strip .study span");
      await expect(names.first()).toBeVisible();
      const strip = page.locator(".orbit-strip");
      await strip.screenshot({ path: `test-results/shots/strip-${lang}-${size.width}.png` });
      if (lang === "en") await screenshotPng(page, `test-results/shots/strip-page-${size.width}.png`);
      const clipped = await names.evaluateAll((spans) =>
        spans
          .filter((s) => s.scrollHeight > s.clientHeight + 1 || s.scrollWidth > s.clientWidth + 1)
          .map((s) => s.textContent),
      );
      expect(clipped).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width);
    });
  }
}
