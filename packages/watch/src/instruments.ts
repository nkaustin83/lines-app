// Visual language shared by the four wall views and the Carbon replay.
import { Braille, carPaint, carbonAt, paint } from "./carbon.ts";
import { carColor, type Look } from "./looks.ts";
import type { Page } from "./page.ts";

export const muted = (look: Look) => ({ fg: look.dither ? "#565b58" : "#9da5ae" });
export const ruleInk = (look: Look) => ({ fg: look.dither ? "#a6a8a1" : "#39424a" });
export function rail(page: Page, x: number, y: number, n: number, look: Look, accent: string) {
  if (n <= 0) return;
  page.put(x, y, "─".repeat(n), ruleInk(look));
  page.put(x, y, "━".repeat(Math.min(5, n)), { fg: accent });
}
export function divider(page: Page, x: number, y: number, bottom: number, look: Look) {
  for (let row = y; row < bottom; row++) page.put(x, row, "│", ruleInk(look));
}
export function meter(page: Page, x: number, y: number, width: number, value: number, total: number, look: Look, ink: string) {
  const active = Math.max(0, Math.min(width, Math.round((width * value) / (total || 1))));
  page.put(x, y, "▰".repeat(active), { fg: ink });
  page.put(x + active, y, "▪".repeat(width - active), ruleInk(look));
}
// A dot trace for thirty equal time bins. An empty minute has no filled dot.
export function trace(page: Page, look: Look, x: number, y: number, width: number, rows: number, values: readonly number[]) {
  const grid = new Braille(width, rows);
  const max = Math.max(...values, 1);
  const dim = ruleInk(look).fg;
  for (let i = 0; i < grid.w; i += 3) for (let j = 0; j < grid.h; j += 5) grid.set(i, j, dim);
  const cyan = carColor(look, 0);
  let last = 0;
  for (let i = 0; i < values.length; i++) {
    const a = Math.floor((i * grid.w) / values.length),
      b = Math.floor(((i + 1) * grid.w) / values.length);
    const h = values[i] ? Math.max(1, Math.round((values[i] * (grid.h - 1)) / max)) : 0;
    for (let u = a; u < b; u++) {
      if (h === 0) continue;
      for (let v = 1; v < h; v++) if ((u + v) % 3 === 0) grid.set(u, grid.h - v, look.dither ? "#89a6a5" : "#21464c");
      grid.set(u, grid.h - h, cyan);
    }
    if (i && h && last) grid.line(a - 1, grid.h - last, a, grid.h - h, cyan);
    last = h;
  }
  if (last > 0) grid.disc(grid.w - 2, grid.h - last, 1.75, look.bar);
  paint(page, grid, x, y, false, look);
}
// Use the last race's model accent in Sign's list. The space returns to the
// rule list as it fills, and the right hand evidence is never displaced.
export function garage(page: Page, look: Look, x: number, y: number, width: number, rows: number, accent: string, progress: number) {
  const g = new Braille(width, rows);
  const end = 1 - (1 - progress) ** 3;
  const cy = g.h / 2,
    len = Math.min(0.93 * g.w, 2.35 * g.h);
  for (const j of [-1, 1]) {
    const edge = Math.round(cy + j * (0.19 * len + 3));
    for (let i = 0; i < g.w; i++) {
      const p = i + Math.round(24 * progress);
      if (p % 7 < 5) g.set(i, edge, p % 14 < 7 ? look.lamp : muted(look).fg);
      if (p % 7 < 3) g.set(i, edge + j, ruleInk(look).fg);
    }
  }
  carbonAt(g, carPaint(look, accent), 0, g.w * (end - 0.5), cy, 0, len);
  paint(page, g, x, y, false, look);
}
// A pair of parallel connections. The dot travels only as the page is
// revealed. It carries no information about whether the host is reachable.
export function loom(page: Page, look: Look, x: number, y: number, width: number, rows: number, progress: number) {
  const g = new Braille(width, rows),
    middle = g.h / 2;
  const pale = ruleInk(look).fg;
  for (let i = 2; i < g.w; i += 6) for (let j = 2; j < g.h; j += 6) g.set(i, j, pale);
  for (const dir of [-1, 1]) {
    const team = carColor(look, dir > 0 ? 0 : 1);
    const span = Math.min(12, middle * 0.62);
    const at = (p: number) => ({ x: Math.round(6 + (g.w - 13) * p), y: Math.round(middle + dir * span * Math.tanh(6 * (p - 0.5))) });
    for (let i = 0; i < g.w; i++) {
      const a = at(i / g.w),
        b = at((i + 1) / g.w);
      g.line(a.x, a.y + dir * 3, b.x, b.y + dir * 3, pale);
      if (i / g.w < progress) g.line(a.x, a.y, b.x, b.y, team);
    }
    for (const p of [0, 1]) {
      const a = at(p);
      g.disc(a.x, a.y, 4, team);
      g.disc(a.x, a.y, 2, null);
    }
    const p = at(progress);
    g.disc(p.x, p.y, 1.7, look.ink);
  }
  paint(page, g, x, y, false, look);
}
