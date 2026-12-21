// A circuit as a road: where it runs, how it bends, and how fast a car could take each part of it. The outline is the web's own, from
// copied/lap-tracks.ts. The speeds are worked out from its bends, as a lap is: as fast as the corner holds, braking before it, and pulling
// away after it. Plain arithmetic: no framework, no clock.
import { lineOf } from "./copied/lap-tracks.ts";

/** Every circuit is driven at one length, in the units a car is measured in, so a car is as long beside one as beside another. */
export const LAP = 900;
const POINTS = 1800;
const STEP = LAP / POINTS;

export interface Spot {
  readonly x: number;
  readonly y: number;
  /** Which way it runs, as an angle. */
  readonly way: number;
  /** How hard it bends: one over the corner's radius. Above 0 it bends to the right, as a screen counts. */
  readonly bend: number;
}

export interface Road {
  readonly place: string;
  /** A part of the lap, from 0 at the line to 1 at the line again. It goes round: 1.2 is 0.2, and so is -0.8. */
  at(lap: number): Spot;
  /** How much of the lap is done when this part of its time has gone. Each third of the time ends at a third of the road. */
  after(time: number): number;
  /** How fast it is there, beside the fastest place of the lap. */
  pace(lap: number): number;
  /** The line a driver takes: how far off the middle, wide on the way in, tight at the middle of the corner, and wide on the way out. */
  side(lap: number): number;
  /** How far the back steps out there: after the middle of a corner, and more where it is tight. */
  slide(lap: number): number;
  /** How tight the road is around there, from 0 on a straight, smoothed, so cars close up and spread out gently. */
  tight(lap: number): number;
  readonly left: number;
  readonly top: number;
  readonly wide: number;
  readonly high: number;
}

const round = (i: number, n: number) => ((i % n) + n) % n;
/** Each value beside its neighbors', on a ring. */
function smooth(values: readonly number[], reach: number): number[] {
  const weights = Array.from({ length: 2 * reach + 1 }, (_, i) => Math.exp(-(((i - reach) / (reach / 2 || 1)) ** 2) / 2));
  const all = weights.reduce((a, b) => a + b, 0);
  return values.map((_, i) => weights.reduce((sum, w, k) => sum + w * values[round(i + k - reach, values.length)]!, 0) / all);
}

/** The most a car can hold in a corner, how hard it stops, how hard it pulls away, and its top speed. Units a second, and by the second. */
const GRIP = 520;
const STOP = 260;
const PULL = 95;
const TOP = 78;
const SLOWEST = 17;

const made = new Map<string, Road>();
export function roadOf({ place, path }: { readonly place: string; readonly path: string }): Road {
  const was = made.get(path);
  if (was) return was;
  const line = lineOf(path);
  const scale = LAP / line.length;
  const raw = Array.from({ length: POINTS }, (_, i) => line.at(i / POINTS));
  // The outline is straight from point to point. A car cannot turn in no time, so the corners are rounded a little.
  const [xs, ys] = [smooth(raw.map((p) => p.x * scale), 5), smooth(raw.map((p) => p.y * scale), 5)];
  const way: number[] = [];
  for (let i = 0; i < POINTS; i++) {
    const [a, b] = [round(i - 1, POINTS), round(i + 1, POINTS)];
    const angle = Math.atan2(ys[b]! - ys[a]!, xs[b]! - xs[a]!);
    const last = way[i - 1];
    // No jump from half a turn to the other: a way is kept near the one before it.
    way.push(last === undefined ? angle : last + Math.atan2(Math.sin(angle - last), Math.cos(angle - last)));
  }
  const bend = smooth(way.map((w, i) => { const next = way[round(i + 1, POINTS)]!; return Math.atan2(Math.sin(next - w), Math.cos(next - w)) / STEP; }), 6);

  // The lap's speeds. It starts from nothing, at the lights, and it ends at full pace, at the flag.
  const speed = bend.map((b) => Math.min(TOP, Math.max(SLOWEST, Math.sqrt(GRIP / Math.max(1e-6, Math.abs(b)) ) * 0.42)));
  for (let i = POINTS - 2; i >= 0; i--) speed[i] = Math.min(speed[i]!, Math.sqrt(speed[i + 1]! ** 2 + 2 * STOP * STEP));
  speed[0] = 6;
  for (let i = 1; i < POINTS; i++) speed[i] = Math.min(speed[i]!, Math.sqrt(speed[i - 1]! ** 2 + 2 * PULL * STEP));
  const clock = [0];
  for (let i = 0; i < POINTS; i++) clock.push(clock[i]! + STEP / ((speed[i]! + speed[Math.min(POINTS - 1, i + 1)]!) / 2));
  // Each sector takes a third of the time, as each is a third of the calls.
  const thirds = [0, POINTS / 3, (2 * POINTS) / 3, POINTS].map((i) => clock[i]!);
  const share = clock.map((t) => {
    const k = t < thirds[1]! ? 0 : t < thirds[2]! ? 1 : 2;
    return (k + (t - thirds[k]!) / (thirds[k + 1]! - thirds[k]!)) / 3;
  });
  const fastest = Math.max(...speed);

  // How hard each place turns, from -1 to 1.
  const hard = bend.map((b) => Math.max(-1, Math.min(1, b * 9)));
  const off = (i: number, units: number) => hard[round(i + Math.round(units / STEP), POINTS)]!;
  const taken = smooth(hard.map((h, i) => 1.9 * h - 0.5 * (off(i, -11) + off(i, 11))), 24);
  const out = smooth(hard.map((h, i) => 0.22 * h + 0.34 * off(i, -9)), 14);

  const tight = smooth(bend.map(Math.abs), 45);

  const between = (values: readonly number[], lap: number): number => {
    const at = round(lap, 1) * POINTS;
    const i = Math.floor(at);
    const [a, b] = [values[i % POINTS]!, values[(i + 1) % POINTS]!];
    return a + (b - a) * (at - i);
  };
  const road: Road = {
    place,
    at(lap) {
      const i = Math.floor(round(lap, 1) * POINTS) % POINTS;
      const part = round(lap, 1) * POINTS - Math.floor(round(lap, 1) * POINTS);
      const [w, next] = [way[i]!, way[(i + 1) % POINTS]!];
      return { x: between(xs, lap), y: between(ys, lap), way: w + Math.atan2(Math.sin(next - w), Math.cos(next - w)) * part, bend: between(bend, lap) };
    },
    after(time) {
      if (time <= 0) return 0;
      if (time >= 1) return 1;
      let [low, high] = [0, POINTS];
      while (high - low > 1) {
        const middle = (low + high) >> 1;
        if (share[middle]! <= time) low = middle;
        else high = middle;
      }
      return (low + (time - share[low]!) / (share[high]! - share[low]! || 1)) / POINTS;
    },
    tight: (lap) => between(tight, lap),
    side: (lap) => between(taken, lap),
    slide: (lap) => between(out, lap),
    pace: (lap) => between(speed, lap) / fastest,
    left: Math.min(...xs),
    top: Math.min(...ys),
    wide: Math.max(...xs) - Math.min(...xs),
    high: Math.max(...ys) - Math.min(...ys),
  };
  made.set(path, road);
  return road;
}
