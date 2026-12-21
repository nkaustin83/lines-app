// Both colour modes sample the same road and camera in 2 × 4 dot coordinates.
// Squares resolves samples into solid shapes. Dots preserves the individual lights.
import { compactDots } from "./dot-data.ts";
import { carbon } from "./carbon-data.ts";
import { dotCell } from "./dots.ts";
import { TrackPaint } from "./track-paint.ts";
import { carbon120, carbon80 } from "./block-data.ts";
import { eighths, type Braille, type carShape } from "./carbon.ts";
import type { Cell, Page } from "./page.ts";

const rgb = (hex: string) => parseInt(hex.slice(1), 16);
const hex = (n: number) => "#" + n.toString(16).padStart(6, "0");
function mix(a: number, b: number, t: number) {
  const channel = (n: number) => Math.round(((a >> n) & 255) * (1 - t) + ((b >> n) & 255) * t);
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}
const silver = [0, 0x13151a, 0x22252b, 0x32353b, 0x484b52, 0x62666e, 0x848990, 0xa7acb4, 0xc4c8cf, 0xdfe2e6, 0xfdfefe];
function livery(team: string) {
  const ink = rgb(team);
  return [...silver, mix(0, ink, 0.57), ink, mix(0xffffff, ink, 0.61)];
}
function sprite(lines: readonly string[]) {
  const width = Math.max(...lines.map((line) => line.length));
  const pixels = new Uint8Array(width * lines.length);
  lines.forEach((line, y) => {
    for (let x = 0; x < line.length; x++) pixels[y * width + x] = ".123456789ABCD".indexOf(line[x]);
  });
  return { pixels, width, height: lines.length };
}
const full = sprite(carbon120), compact = sprite(carbon80);
const detail = sprite(carbon.raw), smallDetail = sprite(compactDots);
type Car = ReturnType<typeof carShape>;
type Point = { x: number; y: number };

// Bake the soft contact shadow from the actual silhouette once. It stays
// under the four tyres and both wings even when the lens rolls.
const shadowMask = new Float32Array(136 * 59);
for (let y = 0; y < 43; y++) for (let x = 0; x < 120; x++) {
  if (!full.pixels[y * 120 + x]) continue;
  for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) {
    const index = (y + 8 + j) * 136 + x + 8 + i;
    shadowMask[index] = Math.max(shadowMask[index], Math.exp(-(i * i + j * j) / 14));
  }
}

// When the car is small, two colours can still follow a diagonal, a wing
// or a pinstripe. Split the eight samples on the channel with the most
// contrast. Each side gets its own average, with no threshold dithering.
function halves(upper: number, lower: number): Cell {
  return upper === lower ? { ch: " ", bg: hex(upper) } : { ch: "▀", fg: hex(upper), bg: hex(lower) };
}
function average(p: Uint32Array, start: number) {
  let r = 0, g = 0, b = 0;
  for (let i = start; i < start + 4; i++) {
    r += p[i] >> 16;
    g += (p[i] >> 8) & 255;
    b += p[i] & 255;
  }
  return mean(r, g, b, 4);
}
function cell(p: Uint32Array, native: boolean): Cell {
  if (p[0] === p[1] && p[0] === p[2] && p[0] === p[3] && p[4] === p[5] && p[4] === p[6] && p[4] === p[7])
    return halves(p[0], p[4]);
  // A kerb or trail behind a transparent half must never retint the car.
  if (native) return halves(average(p, 0), average(p, 4));
  let range = 0, cut = 0, shift = 0;
  for (let channel = 0; channel <= 16; channel += 8) {
    let lo = 255, hi = 0;
    for (let k = 0; k < 8; k++) {
      const n = (p[k] >> channel) & 255;
      lo = Math.min(lo, n);
      hi = Math.max(hi, n);
    }
    if (hi - lo > range) {
      range = hi - lo;
      cut = (hi + lo) / 2;
      shift = channel;
    }
  }
  let r = 0, g = 0, b = 0, r0 = 0, g0 = 0, b0 = 0, n = 0, mask = 0;
  for (let i = 0; i < 8; i++) {
    const v = p[i];
    if (((v >> shift) & 255) > cut) {
      mask |= 1 << i;
      n++;
      r += v >> 16;
      g += (v >> 8) & 255;
      b += v & 255;
    } else {
      r0 += v >> 16;
      g0 += (v >> 8) & 255;
      b0 += v & 255;
    }
  }
  return { ch: eighths[mask], fg: hex(mean(r, g, b, n)), bg: hex(mean(r0, g0, b0, 8 - n)) };
}
function mean(r: number, g: number, b: number, n: number) {
  return (Math.round(r / n) << 16) | (Math.round(g / n) << 8) | Math.round(b / n);
}

export class Blocks {
  readonly width: number;
  readonly height: number;
  readonly track: TrackPaint;
  readonly samples: Uint32Array;
  readonly cars: number[][];
  readonly dots: boolean;
  private readonly material: Uint8Array;
  private native = false;
  private onMap = false;
  private readonly markers: Set<number>;
  private readonly paper: boolean;

  constructor(g: Braille, paper: boolean, teams: string[], place: string, dots = false) {
    this.dots = dots;
    this.material = new Uint8Array(dots ? g.w * g.h : 0);
    this.paper = paper;
    this.width = g.w;
    this.height = g.h;
    this.track = new TrackPaint(place, paper);
    this.samples = new Uint32Array(g.w * g.h);
    this.cars = teams.map(livery);
    this.markers = new Set(this.cars.map((colors) => colors[12]));
  }

  begin() {
    this.native = this.onMap = false;
    this.material.fill(0);
  }

  trail(a: Point, b: Point, car: Car, brake: boolean, step: number) {
    const { samples, width, height } = this;
    const r = Math.max(0.95, car.len * (brake ? 0.028 : 0.017));
    const dx = b.x - a.x, dy = b.y - a.y;
    const length2 = dx * dx + dy * dy || 1;
    const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x) - r)), x1 = Math.min(width, Math.ceil(Math.max(a.x, b.x) + r));
    const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y) - r)), y1 = Math.min(height, Math.ceil(Math.max(a.y, b.y) + r));
    const tint = brake ? 0x858f9c : this.cars[car.id][12];
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
      const x = i + 0.5 - a.x, y = j + 0.5 - a.y;
      const t = (x * dx + y * dy) / length2;
      if (t < 0 || t >= 1) continue;
      const cover = 1 - ((x - dx * t) ** 2 + (y - dy * t) ** 2) / (r * r);
      if (cover <= 0) continue;
      const idx = j * width + i;
      samples[idx] = mix(samples[idx], tint, cover * (1 - (step - 1 + t) / 10) ** 2 * (this.dots ? 0.56 : 0.34));
    }
  }

  shadow(car: Car) {
    const { samples, width, height } = this;
    const { x, y, hx, hy, len, angle } = car;
    const margin = 0.09 * len, scale = 120 / len;
    const c = Math.cos(angle) * scale, s = Math.sin(angle) * scale;
    const x0 = Math.max(0, Math.floor(x - hx - margin)), x1 = Math.min(width, x + hx + margin);
    const y0 = Math.max(0, Math.floor(y - hy - margin)), y1 = Math.min(height, y + hy + margin);
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
      const dx = i + 0.5 - x + len * 0.008, dy = j + 0.5 - y - len * 0.015;
      const u = Math.floor(68 + dx * c + dy * s), v = Math.floor(29.5 + dy * c - dx * s);
      if (u < 0 || v < 0 || u >= 136 || v >= 59) continue;
      const ink = shadowMask[v * 136 + u];
      if (ink > 0) {
        const idx = j * width + i;
        samples[idx] = mix(samples[idx], 0x030508, ink * 0.88);
      }
    }
  }

  car(p: Car, brake: boolean, follow: boolean) {
    const { samples, width, height } = this;
    const { x, y, hx, hy, len, angle } = p;
    if (x + hx < 0 || x - hx > width || y + hy < 0 || y - hy > height) return;
    const colors = this.cars[p.id];
    // At either native size the authored levels are copied pixel for pixel,
    // including the tyre reflections, cockpit, helmet and all three accent tones.
    if (follow && (Math.abs(len - 240) < 1e-6 || Math.abs(len - 160) < 1e-6)) {
      this.native = true;
      if (this.dots) {
        const art = len > 200 ? detail : smallDetail;
        const left = Math.floor((width - art.width) / 2);
        const y0 = 4 * Math.ceil((height / 4 - Math.ceil(art.height / 4)) / 2);
        for (let j = 0; j < art.height; j++) {
          for (let i = 0; i < art.width; i++) {
            const tone = art.pixels[j * art.width + i];
            if (!tone) continue;
            const idx = (y0 + j) * width + left + i;
            samples[idx] = colors[tone];
            this.material[idx] = tone > 10 ? 2 : 1;
          }
        }
        return;
      }
      const art = len > 200 ? full : compact;
      // Align to a whole cell. Give an odd spare row to the pass banner.
      const left = 2 * Math.floor((x - art.width) / 2);
      const top = 4 * Math.ceil((height / 4 - Math.ceil(art.height / 2)) / 2);
      for (let j = 0; j < art.height; j++)
        for (let i = 0; i < art.width; i++) {
          const tone = art.pixels[j * art.width + i];
          if (!tone) continue;
          const idx = (top + 2 * j) * width + left + 2 * i;
          samples[idx] = samples[idx + 1] = samples[idx + width] = samples[idx + width + 1] = colors[tone];
        }
      return;
    }
    // Integrate the footprint of each rotated sample. Give the thin livery
    // and metal highlights extra weight as they get narrower than one pixel.
    const c = Math.cos(angle), s = Math.sin(angle);
    const scale = 120 / len;
    const n = Math.min(6, Math.max(3, Math.ceil(scale)));
    const gain = Math.min(1, Math.max(0, (scale - 0.5) / 2));
    const stepU = c * scale / n, stepV = s * scale / n;
    const x0 = Math.max(0, Math.floor(x - hx)), x1 = Math.min(width, Math.ceil(x + hx));
    const y0 = Math.max(0, Math.floor(y - hy)), y1 = Math.min(height, Math.ceil(y + hy));
    for (let j = y0; j < y1; j++) {
      for (let i = x0; i < x1; i++) {
        let red = 0, green = 0, blue = 0, weight = 0, count = 0, dyed = 0;
        const dx = i - x + 0.5 / n, dy = j - y + 0.5 / n;
        const u = 60 + (dx * c + dy * s) * scale, v = 21.5 + (dy * c - dx * s) * scale;
        for (let b = 0; b < n; b++)
          for (let a = 0; a < n; a++) {
            const tx = Math.floor(u + a * stepU + b * stepV);
            const ty = Math.floor(v + b * stepU - a * stepV);
            if (tx < 0 || tx >= 120 || ty < 0 || ty >= 43) continue;
            let tone = full.pixels[ty * 120 + tx];
            if (!tone) continue;
            // At distance, hold a highlight across each tyre shoulder
            // and separate the wing endplates from the dark suspension.
            const edge = Math.min(ty, 42 - ty);
            if (edge < 10 && ((tx >= 10 && tx < 28) || (tx >= 85 && tx < 102))) {
              if (this.dots) {
                // A narrow specular stripe reads as a tyre, even at four dots across.
                const axle = tx < 28 ? 19 : 94;
                const offset = Math.abs(tx - axle);
                tone = offset < 2 ? (edge <= 1 ? 8 : 5) : edge < 2 || offset >= 7 ? 4 : 2;
              } else if (edge <= 1 && tone >= 4) tone = Math.min(8, tone + 1);
              else if (tone >= 5) tone = 6;
              else tone = Math.max(1, tone - 1);
            } else if ((tx < 5 && tx >= 2) || (tx >= 110 && edge < 5)) tone = 12;
            else if (this.dots && tx > 78 && tx < 108 && Math.abs(ty - 21) === 3 && tone > 3) tone = 7;
            else if (tx > 109 && tone >= 5) tone = Math.min(9, tone + 1);
            if (tone >= 11) dyed++;
            const color = colors[tone];
            const k = tone >= 11 ? 1 + gain * 18 : tone >= 7 ? 1 + gain * 3.2 : 1;
            red += (color >> 16) * k;
            green += ((color >> 8) & 255) * k;
            blue += (color & 255) * k;
            weight += k;
            count++;
          }
        if (!count) continue;
        // Keep the model colour legible where a pinstripe shares a
        // footprint with silver. The close-up retains the original tints.
        const base = mean(red, green, blue, weight);
        const ink = dyed ? mix(base, colors[12], gain * Math.min(0.88, 4 * dyed / count)) : base;
        const idx = j * width + i;
        samples[idx] = mix(samples[idx], ink, Math.min(1, count / (n * n) * (1 + gain * 0.6)));
        if (this.dots && count * 4 >= n * n) this.material[idx] = dyed ? 2 : 1;
      }
    }
    if (brake && len > 48) {
      const bx = Math.floor(x - 0.48 * len * c), by = Math.floor(y - 0.48 * len * s);
      if (bx >= 0 && bx < width && by >= 0 && by < height) samples[by * width + bx] = 0xdb4135;
    }
  }

  // Cache the route without the moving markers. Sample the very same
  // centreline as the dot map, including both sector cuts and the start.
  private chart?: Uint32Array;

  circuit(point: (u: number) => Point, sector: string, ink: string) {
    this.begin();
    this.onMap = true;
    const { samples, width, height, track } = this;
    if (this.chart) {
      samples.set(this.chart);
      return;
    }
    const paper = this.paper;
    const small = width < 112 || height < 40;
    const pad = small ? 1.35 : Math.min(6, height * 0.032, width * 0.017);
    const reach = Math.ceil(pad + 2);
    const ground = paper ? 0xe9e8e1 : 0x090b0c;
    const cross = paper ? 0xd1d0ca : 0x192329;
    const rim = paper ? track.trim[0] : mix(track.trim[1], ground, 0.32);
    const stripe = paper ? 0x424d54 : 0x94a0aa;
    const asphalt = paper ? 0xb2babb : 0x263341;
    samples.fill(ground);
    for (let y = 7; y < height - 2; y += 17)
      for (let x = 6; x < width - 2; x += 17) {
        const j = y * width + x;
        samples[j] = samples[j - 1] = samples[j + 1] = samples[j - width] = samples[j + width] = cross;
      }

    const nearest = new Float32Array(samples.length).fill(Infinity);
    const count = 2400;
    for (let k = 0; k < count; k++) {
      const p = point(k / count);
      const split = Math.min(k % 800, 800 - k % 800);
      for (let j = Math.max(0, Math.floor(p.y) - reach); j <= Math.min(height - 1, Math.ceil(p.y) + reach); j++)
        for (let i = Math.max(0, Math.floor(p.x) - reach); i <= Math.min(width - 1, Math.ceil(p.x) + reach); i++) {
          const idx = j * width + i;
          const d = Math.hypot(i + 0.5 - p.x, j + 0.5 - p.y);
          if (d >= nearest[idx] || d > pad + 1.25) continue;
          nearest[idx] = d;
          if (d > pad) samples[idx] = mix(ground, rim, (pad + 1.25 - d) * 0.32);
          else if (small) samples[idx] = d < 0.57 ? stripe : mix(rim, ground, (d - 0.57) * 0.8);
          else if (split < 5) samples[idx] = k < 400 || k > 2000 ? rgb(ink) : rgb(sector);
          else if (d < pad * 0.43) samples[idx] = asphalt;
          else if (d < pad * 0.74) samples[idx] = stripe;
          else samples[idx] = rim;
        }
    }
    if (small) for (const u of [0, 1 / 3, 2 / 3]) {
      const a = point(u), b = point(u + 0.002);
      const theta = Math.atan2(b.y - a.y, b.x - a.x);
      for (let d = -2; d <= 2; d += 0.4) {
        const i = Math.floor(a.x - d * Math.sin(theta)), j = Math.floor(a.y + d * Math.cos(theta));
        if (i >= 0 && i < width && j >= 0 && j < height) samples[j * width + i] = rgb(u ? sector : ink);
      }
    }
    this.chart = samples.slice();
  }

  marker(p: Car) {
    const { width, height, samples } = this;
    const r = Math.min(3.2, Math.max(width < 112 ? 1.5 : 2.2, p.len * 0.24));
    for (let y = Math.max(0, Math.floor(p.y - r - 1)); y < Math.min(height, p.y + r + 1); y++) {
      for (let x = Math.max(0, Math.floor(p.x - r - 1)); x < Math.min(width, p.x + r + 1); x++) {
        const d = Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y);
        if (this.dots && d <= r + 0.55) this.material[y * width + x] = d <= r ? 2 : 0;
        if (d <= r + 0.55) samples[y * width + x] = d > r ? (this.paper ? 0xe9e8e1 : 0x090b0c) : this.cars[p.id][12];
      }
    }
  }

  // Keep marker colours exact when the tiny inset has to fit a split
  // line, a car and part of the track into a single terminal cell.
  private mapCell(colors: Uint32Array) {
    let a = 0, b = 0, mask = 0;
    for (let k = 0; k < 8; k++) {
      const c = colors[k];
      if (!this.markers.has(c)) continue;
      if (!a) a = c;
      if (c === a) mask |= 1 << k;
      else b = c;
    }
    if (!mask) return cell(colors, false);
    return { ch: eighths[mask], fg: hex(a), bg: hex(b || (this.paper ? 0xe9e8e1 : 0x090b0c)) };
  }

  paint(page: Page, left: number, top: number) {
    const { samples, width, height } = this;
    const colors = new Uint32Array(8);
    const material = new Uint8Array(8);
    for (let y = 0; y < height; y += 4)
      for (let x = 0; x < width; x += 2) {
        const j = y * width + x;
        for (let k = 0; k < 4; k++) {
          colors[2 * k] = samples[j + k * width];
          colors[2 * k + 1] = samples[j + k * width + 1];
          if (this.dots) {
            material[2 * k] = this.material[j + k * width];
            material[2 * k + 1] = this.material[j + k * width + 1];
          }
        }
        page.cells[(top + y / 4) * page.columns + left + x / 2] = this.dots
          ? dotCell(colors, material, this.paper, this.onMap, this.native)
          : this.onMap ? this.mapCell(colors) : cell(colors, this.native);
      }
  }
}
