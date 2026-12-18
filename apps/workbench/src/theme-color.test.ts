import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import look from "./looks/lines-geist.json" with { type: "json" };

// Each page tells the browser its background, light and dark, so the bar around it matches: the look's own bg, never a copy that drifts.
test("each page's theme-color is Lines' look's background, light and dark", () => {
  for (const page of ["index.html", "admin.html", "setup.html"]) {
    const html = readFileSync(new URL(`../${page}`, import.meta.url), "utf8");
    for (const mode of ["light", "dark"] as const) {
      const meta = new RegExp(`<meta name="theme-color" content="(#[0-9A-Fa-f]{6})" media="\\(prefers-color-scheme: ${mode}\\)" />`).exec(html);
      assert.ok(meta, `${page}: no theme-color for ${mode}`);
      assert.equal(meta[1]!.toUpperCase(), look[mode].bg.toUpperCase(), `${page}, ${mode}`);
    }
  }
});
