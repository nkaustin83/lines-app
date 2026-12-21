// One braille character contains eight round lights, all in one ink.
// Use the second terminal colour for the underlying carbon or asphalt.
import { bits } from "./carbon.ts";
import type { Cell } from "./page.ts";

const masks = Array.from({ length: 256 }, (_, n) => String.fromCharCode(0x2800 + n));
const hex = (n: number) => "#" + n.toString(16).padStart(6, "0");
const tone = (r: number, g: number, b: number) =>
  (Math.min(255, Math.round(r)) << 16) | (Math.min(255, Math.round(g)) << 8) | Math.min(255, Math.round(b));
function mix(a: number, b: number, t: number) {
  const f = 1 - t;
  return tone((a >> 16) * f + (b >> 16) * t, ((a >> 8) & 255) * f + ((b >> 8) & 255) * t, (a & 255) * f + (b & 255) * t);
}
function energy(rgb: number, paper: boolean) {
  const r = rgb >> 16, g = (rgb >> 8) & 255, b = rgb & 255;
  const peak = Math.max(r, g, b), floor = Math.min(r, g, b);
  const y = (r + 2 * g + b) / 4;
  return paper ? 236 - (floor + y) / 2 : (peak + y) / 2;
}

export function dotCell(colors: Uint32Array, material: Uint8Array, paper: boolean, map: boolean, native: boolean): Cell {
  const ground = paper ? 0xe9e8e1 : 0x090b0c;
  const racing = !map && !native;
  let peak = -256, low = 256, body = 0, dye = 0;
  for (let i = 0; i < 8; i++) {
    const e = energy(colors[i], paper);
    peak = Math.max(peak, e);
    low = Math.min(low, e);
    if (material[i]) body |= bits[i];
    if (material[i] === 2) dye |= bits[i];
  }
  if (map && peak <= 13 && !body) return { ch: " ", bg: hex(ground) };
  // Keep shallow ramps continuous. Where a wing crosses a dark cell, use
  // a lower threshold at distance so its thin edge survives the turn.
  const cut = peak - low < (body ? 27 : 21) ? low : low + (peak - low) * (racing && body ? 0.27 : 0.42);
  let accent = 0, ar = 0, ag = 0, ab = 0;
  let n = 0, mask = 0, r = 0, g = 0, b = 0, r0 = 0, g0 = 0, b0 = 0;
  for (let i = 0; i < 8; i++) {
    const c = colors[i];
    const painted = material[i] === 2;
    if (painted) {
      ar += c >> 16; ag += (c >> 8) & 255; ab += c & 255; accent++;
    }
    // Protect team paint. Only the small cars share its ink with silver
    // highlights. In Follow the authored pinstripes stay one dot wide.
    const highlight = racing && material[i] === 1 && energy(c, paper) >= (paper ? 128 : 85);
    if (dye ? painted || highlight : energy(c, paper) >= cut) {
      mask |= bits[i];
      n++;
      r += c >> 16; g += (c >> 8) & 255; b += c & 255;
    } else {
      r0 += c >> 16; g0 += (c >> 8) & 255; b0 += c & 255;
    }
  }
  const upper = tone(r / n, g / n, b / n);
  const base = n === 8 ? ground : tone(r0 / (8 - n), g0 / (8 - n), b0 / (8 - n));
  let ink = upper;
  if (racing && body && dye) {
    const paint = tone(ar / accent, ag / accent, ab / accent);
    ink = mix(paint, paper ? 0x171921 : 0xffffff, 0.68 * (1 - accent / n));
  } else if (!dye && !paper) {
    const gain = body && !native ? 1.35 : map ? 1.2 : 1.15;
    const lift = body && racing ? 31 : 0;
    ink = tone(r / n * gain + lift, g / n * gain + lift, b / n * gain + lift);
  }
  const backing = body ? (native ? 0.14 : 0.23) : (n === 8 ? 0.09 : 0.28);
  const substrate = mix(ground, n === 8 ? upper : base, map ? 0.08 : backing);
  return { ch: masks[mask], fg: hex(ink), bg: hex(substrate) };
}
