// Native dot renderer for the signed-off replay. Carbon is the garage's 240 × 85
// material map and the original 120 × 22 foreground/mask pairs for a full-size shot.
import type { Look } from "./looks.ts";
import type { Page } from "./page.ts";
import { carbon } from "./carbon-data.ts";

export const bits = [1, 8, 2, 16, 4, 32, 64, 128];
export class Braille {
  readonly cols: number;
  readonly rows: number;
  readonly w: number;
  readonly h: number;
  readonly mask: Uint8Array;
  fg: string[];
  constructor(cols: number, rows: number) {
    this.cols = cols;
    this.rows = rows;
    this.w = cols * 2;
    this.h = rows * 4;
    this.mask = new Uint8Array(cols * rows);
    this.fg = new Array(cols * rows);
  }
  clear() {
    this.mask.fill(0);
    this.fg.fill("");
  }
  set(x: number, y: number, hex: string | null) {
    if (x < 0 || x >= this.w || y < 0 || y >= this.h) return;
    const i = (y >> 2) * this.cols + (x >> 1);
    if (!hex) {
      this.mask[i] &= ~bits[((y & 3) << 1) + (x & 1)];
      return;
    }
    this.mask[i] |= bits[((y & 3) << 1) + (x & 1)];
    this.fg[i] = hex;
  }
  line(x0: number, y0: number, x1: number, y1: number, hex: string | null) {
    const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) || 1;
    for (let k = 0; k <= n; k++) this.set(Math.round(x0 + ((x1 - x0) * k) / n), Math.round(y0 + ((y1 - y0) * k) / n), hex);
  }
  disc(x: number, y: number, r: number, hex: string | null) {
    for (let i = Math.floor(x - r); i <= x + r; i++)
      for (let j = Math.floor(y - r); j <= y + r; j++) if ((i - x) ** 2 + (j - y) ** 2 <= r * r) this.set(i, j, hex);
  }

  car(col: number, row: number, pal: string[]) {
    for (let y = 0, j = 0; y < 22; y++)
      for (let x = 0; x < 120; x++, j += 2) {
        const mask = carbon.data.charCodeAt(j) - 0x2800;
        if (mask <= 0) continue;
        const i = (row + y) * this.cols + col + x;
        this.mask[i] = mask;
        this.fg[i] = pal[+carbon.data[j + 1]];
      }
  }
}
// Sum the actual garage pixels under each projected dot. The integral planes
// make a wide shot cost the same per dot as a close-up, without scaling a
// coarse sprite up again when the camera moves between two zoom levels.
const stride = 241;
const plane = () => new Uint32Array(stride * 86);
const body = plane(), light = plane(), silver = plane(), livery = plane();
for (let y = 0; y < 85; y++) {
  for (let x = 0; x < 240; x++) {
    const i = (y + 1) * stride + x + 1;
    const t = ".123456789ABCD".indexOf(carbon.raw[y][x]);
    const add = (p: Uint32Array, n: number) => {
      p[i] = n + p[i - 1] + p[i - stride] - p[i - stride - 1];
    };
    add(body, +(t > 0));
    add(light, t > 10 ? 0 : t);
    add(silver, +(t >= 6 && t <= 10));
    add(livery, +(t > 10));
  }
}
function area(p: Uint32Array, a: number, b: number, width: number) {
  return p[b] - p[b - width] - p[a + width] + p[a];
}
const tones = [0, 9, 8, 2, 3, 4, 5, 7, 6, 6, 6];
const count8 = (v: number) => {
  let n = 0;
  for (; v; v &= v - 1) n++;
  return n;
};
/** In braille the body fills all but its darkest: the cockpit and the rubber. */
const DARKEST = 1.3;

export function carPaint(look: Look, team: string) {
  return look.dither
    ? ["", team, "#777976", "#555653", "#393c3c", "#2b2e2e", "#090b0c", "#15181a", "#92948e", "#a7a8a2"]
    : ["", team, ...carbon.palette.slice(2)];
}
export function carShape(id: number, x: number, y: number, angle: number, len: number) {
  const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
  const hx = (c * 0.5 + s * 0.178) * len, hy = (s * 0.5 + c * 0.178) * len;
  return { x, y, id, angle, len, hx, hy };
}
// Only one ink fits a cell. Keep the pinstripe's own dots separate from
// the metallic highlights and leave the dark cockpit and wheel gaps open.
export function carbonAt(
  g: Braille,
  pal: string[],
  id: number,
  x: number,
  y: number,
  angle: number,
  len: number,
  brake = false,
  exact = false,
  dense = false,
) {
  const shape = carShape(id, x, y, angle, len);
  const { hx, hy } = shape;
  const c = Math.cos(angle), s = Math.sin(angle);
  if (x + hx < 0 || x - hx > g.w || y + hy < 0 || y - hy > g.h) return shape;
  if (exact) {
    g.car(Math.round(x / 2 - 60), Math.round(y / 4 - 11), pal);
    return shape;
  }
  const inv = 240 / len;
  const r = Math.max(0.5, inv * 0.5);
  // Ease the contrast compensation out as the lens fills with the car.
  const reduction = Math.min(1, Math.max(0, (85 - len) / 50));
  const x0 = Math.max(0, Math.floor((x - hx - 1) / 2)),
    y0 = Math.max(0, Math.floor((y - hy - 1) / 4));
  const x1 = Math.min(g.cols, Math.ceil((x + hx + 1) / 2)),
    y1 = Math.min(g.rows, Math.ceil((y + hy + 1) / 4));

  for (let j = y0; j < y1; j++) {
    for (let i = x0; i < x1; i++) {
      let mask = 0,
        peak = 0,
        accent = 0,
        highlights = 0,
        solid = false;
      const tx = i * 2 + 0.5 - x,
        ty = j * 4 + 0.5 - y;
      const startU = 120 + (tx * c + ty * s) * inv,
        startV = 42.5 + (ty * c - tx * s) * inv;
      for (let bit = 0; bit < 8; bit++) {
        const u = startU + ((bit & 1) * c + (bit >> 1) * s) * inv,
          v = startV + ((bit >> 1) * c - (bit & 1) * s) * inv;
        if (u < 0 || v < 0 || u >= 240 || v >= 85) continue;
        const left = Math.max(0, Math.round(u - r)), right = Math.min(240, Math.round(u + r));
        const top = Math.max(0, Math.round(v - r)), bottom = Math.min(85, Math.round(v + r));
        const a = top * stride + left, b = bottom * stride + right, w = right - left;
        const count = area(body, a, b, w);
        if (!count || count < 0.28 * w * (bottom - top)) continue;
        solid = true;
        const dye = area(livery, a, b, w);
        const bitMask = bits[bit];
        if (dye >= count * (0.18 - 0.09 * reduction)) {
          accent |= bitMask;
          continue;
        }
        const mean = area(light, a, b, w) / count;
        const edge = area(silver, a, b, w) / count;
        // The tyre shoulder and its narrow reflection survive reduction.
        const wheel = (v < 20 || v > 65) && ((u > 21 && u < 55) || (u > 170 && u < 204));
        // The dark carbon is filled too. The darkest, the cockpit and the rubber, stays open.
        if (mean < (wheel ? 1.5 : dense ? DARKEST : 1.6) && edge < 0.15) continue;
        const tone = Math.round(mean + Math.min(edge * 4, 1.3) + (wheel ? 1.7 : reduction));
        if (tone >= 4) highlights |= bitMask;
        peak = Math.max(peak, tone);
        mask |= bitMask;
      }
      if (!solid) continue;
      const index = j * g.cols + i;
      if (dense) {
        // Every dot of the body, in the ink of whichever has more of the cell: the model's colour or the metal.
        g.mask[index] = accent | mask;
        g.fg[index] = count8(accent) >= count8(mask) ? pal[1] : pal[tones[Math.min(10, peak)]];
      } else if (accent) {
        g.mask[index] = accent;
        g.fg[index] = pal[1];
      } else {
        g.mask[index] = peak >= 7 && reduction < 0.7 && !dense ? highlights : mask;
        g.fg[index] = pal[tones[Math.min(10, peak)]];
      }
    }
  }
  if (brake && len > 48) g.disc(x - 0.48 * len * c, y - 0.48 * len * s, Math.max(1, len * 0.011), "#db4135");
  return shape;
}
const glyphs = Array.from({ length: 256 }, (_, i) => String.fromCharCode(0x2800 + i));
// A braille letter draws each dot as a point in the middle of its quarter, and the font leaves a band with no dot between two rows: in
// Windows Terminal's own font, 5 of every 19 pixels, so a filled area reads as stripes. An octant (U+1CD00) fills each eighth of the cell
// edge to edge, at the same 2 by 4. 26 of the 256 had a letter before the octants did, and keep it.
const older: Record<number, string> = {
  0: " ", 1: "\u{1CEA8}", 2: "\u{1CEAB}", 3: "\u{1FB82}", 5: "\u2598", 10: "\u259D", 15: "\u2580", 20: "\u{1FBE6}", 40: "\u{1FBE7}",
  63: "\u{1FB85}", 64: "\u{1CEA3}", 80: "\u2596", 85: "\u258C", 90: "\u259E", 95: "\u259B", 128: "\u{1CEA0}", 160: "\u2597",
  165: "\u259A", 170: "\u2590", 175: "\u259C", 192: "\u2582", 240: "\u2584", 245: "\u2599", 250: "\u259F", 252: "\u2586", 255: "\u2588",
};
export const eighths: string[] = [];
for (let v = 0, next = 0x1cd00; v < 256; v++) eighths[v] = older[v] ?? String.fromCodePoint(next++);
/** Each braille letter as the octant with the same dots: braille's dot k is the octant's eighth k, row by row. */
const octants = new Map(
  glyphs.map((letter, mask) => [letter, eighths[bits.reduce((v, bit, k) => (mask & bit ? v | (1 << k) : v), 0)]!] as const),
);
/** The same words with every braille letter as its octant. */
export const filled = (words: string) => words.replace(/[\u2800-\u28FF]/g, (letter) => octants.get(letter)!);

export function paint(page: Page, grid: Braille, left: number, top: number, plain: boolean, look: Look) {
  const { cols, mask, fg } = grid;
  // In monochrome, keep the kerbs, car bodies and markings legible by omitting ground texture.
  const quiet = look.dither ? lightTexture : darkTexture;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || (plain && quiet.has(fg[i]))) continue;
    const index = (top + Math.floor(i / cols)) * page.columns + left + (i % cols);
    page.cells[index] = { ch: glyphs[mask[i]], fg: fg[i] };
  }
}
const darkTexture = new Set(["#1b2024", "#263e34", "#1b3028", "#14211e", "#2c3237"]);
const lightTexture = new Set(["#bcbcb6", "#9ca89a", "#b7bdb1", "#d2d4ca", "#a7aba6"]);
