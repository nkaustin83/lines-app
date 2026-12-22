import assert from "node:assert/strict";
import { test } from "node:test";
import { watchTest } from "../src/app.ts";
import { carbon } from "../src/carbon-data.ts";
import { bits } from "../src/carbon.ts";
import { compactDots } from "../src/dot-data.ts";
import { dotCell } from "../src/dots.ts";
import { OUT_MS } from "../src/scene.ts";
import { made } from "./races.ts";

test("Dots preserves all 256 braille masks and the ink of each marker", () => {
  const paint = 0x33dbea;
  for (let mask = 0; mask < 256; mask++) {
    const m = Uint8Array.from(bits, bit => mask & bit ? 2 : 0);
    const p = Uint32Array.from(m, role => role ? paint : 0x090b0c);
    const cell = dotCell(p, m, false, true, false);
    assert.equal(cell.ch, mask ? String.fromCharCode(0x2800 + mask) : " ");
    if (mask) assert.equal(cell.fg, "#33dbea");
  }
});

test("Follow retains the garage pinstripes on both masters and changes accent with model", () => {
  const run = made("sort", { cases: 150, models: ["x/one", "x/two", "x/three"] });
  for (const [columns, rows, master, top] of [[120, 38, carbon.raw, 6], [80, 24, compactDots, 3]] as const) {
    for (const look of ["night", "paper"] as const) {
      const { app } = watchTest({ run, kept: "example", date: "Dec 19, 2026", madeUp: false, look }, { columns, rows });
      app.advance(1);
      app.press("x");
      app.advance(1);
      app.advance(OUT_MS + 4549);
      app.press("t");
      app.advance(0);
      for (const [i, accent] of (look === "night" ? ["#e879f9", "#a6e22e"] : ["#8a3fa0", "#35721a"]).entries()) {
        app.press(String(i + 2));
        app.advance(0);
        let solid = 0;
        for (let y = 0; y < master.length; y += 4) {
          for (let x = 0; x < 2 * columns; x += 2) {
            let mask = 0, plain = true;
            for (let k = 0; k < 8; k++) {
              const tone = master[y + (k >> 1)]?.[x + (k & 1)] ?? ".";
              if ("BCD".includes(tone)) mask |= bits[k];
              if (tone === "B" || tone === "D") plain = false;
            }
            if (!mask) continue;
            const c = app.cell(x / 2, top + y / 4);
            assert.equal(c.text, String.fromCharCode(0x2800 + mask), [columns, look, x, y].join(" "));
            if (plain) {
              assert.equal(c.fg, accent);
              solid++;
            }
          }
        }
        assert.ok(solid > 40);
      }
    }
  }
});
