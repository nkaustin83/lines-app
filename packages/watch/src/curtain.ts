// Opening and exit use the same dot pitch, Carbon materials and team colours as the road.
import { Braille, carPaint, carbonAt, paint } from "./carbon.ts";
import { carColor, type Look } from "./looks.ts";
import { Page } from "./page.ts";

export const INTRO_MS = 2800;
export const OUTRO_MS = 2000;
const unit = (t: number) => Math.max(0, Math.min(1, t));
const ease = (t: number) => unit(t) ** 2 * (3 - 2 * unit(t));
const word = [
  "1100000 11111 1100011 1111111 1111111",
  "1100000 11111 1110011 1111111 1111111",
  "1100000 01110 1111011 1100000 1100000",
  "1100000 01110 1101111 1111110 1111111",
  "1100000 01110 1100111 1100000 0000011",
  "1111111 11111 1100011 1111111 1111111",
  "1111111 11111 1100011 1111111 1111111",
];
/** The wordmark is sampled in its own coordinates, so every width gets a crisp italic edge. */
export function wordmark(g: Braille, look: Look, cy: number, width: number, reveal = 1, scaleY = 1) {
  const scale = width / 40,
    h = scale * 8 * scaleY;
  const x0 = (g.w - width) / 2,
    y0 = cy - h / 2;
  for (let y = Math.max(0, Math.ceil(y0)); y < Math.min(g.h, y0 + h); y++) {
    const row = word[Math.floor((7 * (y - y0)) / h)];
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(g.w, x0 + width); x++) {
      const u = (x - x0) / scale - (1 - (y - y0) / h) * 2.8;
      if (u > reveal * 40 || row[Math.floor(u)] !== "1") continue;
      g.set(x, y, u > reveal * 40 - 2 ? carColor(look, 0) : look.ink);
    }
  }
}
function kerbs(g: Braille, look: Look, t: number, cy: number, radius: number, size: number) {
  const grey = look.dither ? "#93958e" : "#40494d";
  for (const sign of [-1, 1]) {
    for (let x = 0; x < g.w; x++) {
      const y = Math.round(cy + sign * radius);
      const k = (x + Math.floor(t * g.w * 2)) % size;
      const color = Math.floor((x + t * g.w * 2) / size) % 2 ? look.lamp : look.ink;
      for (let j = 1; j <= 3; j++) if (k > 1) g.set(x, y + sign * j, color);
      g.set(x, y - sign, grey);
      if (k % 3 === 0) g.set(x, y + sign * 6, grey);
    }
  }
}
function streak(g: Braille, x: number, y: number, len: number, color: string) {
  const end = Math.min(g.w - 1, Math.floor(x));
  const start = Math.max(0, Math.floor(x - len));
  if (start < end) g.line(start, Math.round(y), end, Math.round(y), color);
}
function sprint(g: Braille, look: Look, t: number, exit: boolean) {
  const w = g.w,
    h = g.h,
    cy = h / 2;
  const grey = look.dither ? "#a5a8a4" : "#34414b";
  const size = Math.min(0.91 * w, 2 * h);
  if (!exit) {
    // Pull back from a full Carbon, then let its rear wing uncover the name.
    const zoom = ease(t / 0.47);
    const distance = ease((t - 0.32) / 0.51);
    const length = size * (1.32 - 0.61 * zoom);
    const center = w * (-0.68 + 1.12 * (1 - (1 - unit(t / 0.46)) ** 3) + 1.05 * distance);
    const rear = center - length * 0.48;
    const bound = h * (0.49 - 0.22 * zoom) + 12 * ease((t - 0.86) / 0.14);
    kerbs(g, look, t * t, cy, bound, Math.max(7, Math.round(length * 0.07)));
    for (let j = 0; j < 22; j++) {
      const y = cy + Math.sin(j * 12.42) * bound * 0.84;
      const x = w * (1.4 - ((j * 0.713 + 2.8 * t) % 1.6));
      if (t < 0.76) streak(g, x, y, w * (0.015 + 0.043 * (j % 4)), grey);
    }
    const nameWidth = Math.min(w * 0.72, h * 2.05);
    const reveal = unit((rear - (w - nameWidth) / 2) / nameWidth);
    if (reveal > 0) wordmark(g, look, cy, nameWidth, reveal, 1 - 0.98 * ease((t - 0.936) / 0.064));
    for (const sign of [-1, 1]) {
      const y = cy + sign * length * 0.132;
      for (let j = 0; j < 3; j++) streak(g, rear, y + j * sign, length * (0.53 - j * 0.13), carColor(look, j));
    }
    carbonAt(g, carPaint(look, carColor(look, 0)), 0, center, cy, 0, length);
    return;
  }
  // The trailing cars cross a waving finish banner. The flag runs across the
  // terminal and folds away, leaving the wordmark to contract to a single line.
  const shift = ease((t - 0.13) / 0.64);
  const x0 = w * (1.06 - 2.26 * shift);
  if (t < 0.64) {
    kerbs(g, look, t, cy, h * 0.365, 10);
    for (let i = 2; i >= 0; i--) {
      const x = w * (-0.09 - i * 0.24 + t * 2.68);
      const y = h * (0.265 + i * 0.235);
      const team = carColor(look, i);
      const len = Math.min(0.48 * w, 0.57 * h);
      streak(g, x - len * 0.47, y, w * 0.39, team);
      carbonAt(g, carPaint(look, team), i, x, y, 0, len);
    }
  }
  if (t > 0.49) wordmark(g, look, cy, Math.min(w * 0.54, h * 1.9), 1, 1 - 0.995 * ease((t - 0.84) / 0.145));
  const sq = Math.max(8, Math.floor(h / 8));
  for (let x = 0; x < w; x++) {
    const height = Math.sin((x / sq) * 0.85 - t * 14) * sq * 0.46;
    for (let y = 0; y < h; y++) {
      const dx = x - x0 - (cy - y) * 0.22;
      if (dx < 0 || dx > w * 1.06) continue;
      const band = Math.floor(dx / sq) + Math.floor((y + height) / sq);
      const edge = dx < 3 || dx > w * 1.06 - 4;
      g.set(x, y, edge ? carColor(look, 0) : band & 1 ? look.ink : null);
    }
  }
}
export function curtainPage(columns: number, rows: number, look: Look, plain: boolean, ms: number, closing: boolean, notice: string) {
  const page = new Page(columns, rows);
  const width = Math.min(columns, 240),
    height = Math.min(rows - 4, 76);
  const grid = new Braille(width, height);
  const t = unit(ms / (closing ? OUTRO_MS : INTRO_MS));
  sprint(grid, look, t, closing);
  paint(page, grid, Math.floor((columns - width) / 2), Math.floor((rows - height) / 2), plain, look);
  const dim = { fg: look.dither ? "#505550" : "#9da5ae" };
  if (notice) page.put(1, rows - 1, notice, dim);
  if (t < 0.91) page.right(columns - 2, rows - 1, closing ? "Closing" : "Any key to skip", dim);
  return page;
}
