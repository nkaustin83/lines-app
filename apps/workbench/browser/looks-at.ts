// A screen as a person may meet it: light and dark, wide and on a phone. Each is held to the page's own width, and kept as a picture when
// LINES_PHASE_H names a folder, for the orchestrator's and Nate's look: .lines/review/phase-h.
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { expect, type Locator, type Page } from "@playwright/test";

const OUT = process.env["LINES_PHASE_H"];
const WIDE = { width: 1280, height: 900 };
// Tall, so a long form or report is in one picture, whole. Its width is what is looked at.
const SIZES = [["wide", { width: 1280, height: 1800 }], ["phone", { width: 390, height: 2600 }]] as const;

/** `moving` leaves motion as it is, for what only shows while it moves. */
export async function looksAt(page: Page, name: string, of: Locator, { moving = false } = {}): Promise<void> {
  if (OUT) mkdirSync(OUT, { recursive: true });
  for (const [size, viewport] of SIZES) {
    await page.setViewportSize(viewport);
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: moving ? "no-preference" : "reduce" });
      await expect(of.first()).toBeVisible();
      // Nothing is cut off at the side, and no word runs out of its box.
      const over = () => of.first().evaluate((el) => {
        const edge = document.documentElement.clientWidth;
        const out = [...el.querySelectorAll<HTMLElement>("*")].filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && (r.right > edge + 1 || r.left < -1) && !e.closest(".overflow-x-auto");
        });
        return out.slice(0, 3).map((e) => `${e.tagName} ${e.textContent?.slice(0, 40)}`);
      });
      // The page lays itself out again for its new width, so each is asked until it has.
      await expect.poll(over, { message: `${name}, ${size}, ${colorScheme}: nothing past the side` }).toEqual([]);
      // No control lies on another: a picker once ran under the one beside it, and its arrow was hidden.
      const on = () => of.first().evaluate((el) => {
        const all = [...el.querySelectorAll<HTMLElement>("input, select, textarea, button, a")].map((e) => ({ e, r: e.getBoundingClientRect() })).filter(({ r }) => r.width > 0 && r.height > 0);
        const words = (e: HTMLElement) => `${e.tagName} ${(e.getAttribute("aria-label") ?? e.closest("label")?.textContent ?? e.textContent ?? "").slice(0, 30)}`;
        return all.flatMap((a, i) => all.slice(i + 1).flatMap((b) => (!a.e.contains(b.e) && !b.e.contains(a.e) && Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 1 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 1 ? [`${words(a.e)} on ${words(b.e)}`] : [])));
      });
      await expect.poll(on, { message: `${name}, ${size}, ${colorScheme}: no control on another` }).toEqual([]);
      if (!OUT) continue;
      await of.first().scrollIntoViewIfNeeded();
      await of.first().screenshot({ path: join(OUT, `${name}-${size}-${colorScheme}.png`) });
    }
  }
  await page.setViewportSize(WIDE);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: null });
}
