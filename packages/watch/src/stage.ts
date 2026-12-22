// A lap in circuit coordinates. The different cameras sample one set of car poses.
// The score, positions and timing come from the same Lines replay for every view.
import { Blocks } from "./blocks.ts";
import { bits, Braille, carbonAt, carPaint, carShape } from "./carbon.ts";
import { roadOf, type Road } from "./road.ts";
import type { TRACKS } from "./copied/lap-tracks.ts";
import { posesAt, type Plan } from "./staging.ts";
import { carColor, type Look } from "./looks.ts";
import { sceneAt, OUT_MS } from "./scene.ts";

type Point = { x: number; y: number };
type Node = Point & { a: number; k: number };
type Track = (typeof TRACKS)[number];
type Tripod = { center: Point; across: number; angle: number; d: number };
type Shot = Tripod & { shot: string; map?: false; /** The last shot as mended, where the one approved would not hold the winner whole. */ mended?: true };
type Cut = [number, string, number?];
export type CameraMode = "director" | "chase" | "focus" | "circuit";
export interface FrameOptions {
  columns: number;
  rows: number;
  track: Track;
  at: number;
  look: Look;
  camera?: CameraMode;
  selected?: number;
  reduced?: boolean;
  blocks?: boolean;
  dots?: boolean;
}
const tau = Math.PI * 2;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const wrap = (n: number, m = 1) => ((n % m) + m) % m;
const noise = Uint8Array.from({ length: 65536 }, (_, i) => {
  let x = Math.imul(i + 15, 0x45d9f3b);
  x = Math.imul((x >>> 16) ^ x, 0x45d9f3b);
  return ((x >>> 16) ^ x) & 255;
});
const rand = (a: number, b: number) => noise[(Math.imul(a, 173) + Math.imul(b, 1031)) & 65535];

const mix = (a: number, b: number, f: number) => a + (b - a) * f;
const ease = (f: number) => {
  f = clamp(f, 0, 1);
  return f * f * (3 - 2 * f);
};
const angleDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const pointMix = (a: Point, b: Point, t: number) => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) });
const DENSE = { tarmac: 230, grass: 160 };
const L = 1800,
  LEN = 5.8,
  HALF = 5.5;

/**
 * `dense` is for braille: its rows are parted by a band no dot can fill, so the cars, the tarmac and the grass take every dot they can.
 * Octants are drawn as they are: filled edge to edge, every other dot is already dense.
 */
export function createStage(plan: Plan, illustrated = false, dense = false) {
  const originalDuration = plan.replay.lasts;
  const demo = { ms: originalDuration, grid: plan.grid, turns: plan.turns };
  let paper: boolean,
    ink: string,
    teams: string[],
    carPal: string[][],
    trail: string[][],
    shade: string[],
    sector: string,
    follow: number,
    still: boolean,
    grid: Braille;
  function palette(look: Look) {
    paper = look.dither;
    ink = look.ink;
    sector = look.sector;
    teams = plan.replay.lanes.map((_, i) => carColor(look, i));
    carPal = teams.map((team) => carPaint(look, team));
    shade = paper
      ? ["#d2d1cb", "#c3c1bb", "#adafa9", "#91928e", "#747673", "#46494a", "#1a1c20", "#971f1c", "#ca6458", "#825949"]
      : ["#191d21", "#20262b", "#2b3238", "#41484e", "#626970", "#888e95", "#cbd0d3", "#de5448", "#9d3f3a", "#643333"];
    trail = paper
      ? [
          ["#c2d8d2", "#7ab2b1", "#438d8e"],
          ["#dfcddd", "#b294b7", "#946aa0"],
          ["#c8d5b5", "#a3bf88", "#729d50"],
        ]
      : [
          ["#11262b", "#16444b", "#246970"],
          ["#29182d", "#45254c", "#743a7e"],
          ["#1e2a13", "#35471a", "#556e20"],
        ];
  }
  const timingMarks = plan.lines;
  function course({ place, path, progress }: Track & { progress: number[] }) {
    const pts = Array.from(path.matchAll(/[ML]([\d.]+) ([\d.]+)/g), (m) => [+m[1], +m[2]]);
    pts.push(pts[0]);
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const length = cum.at(-1)!;
    const at = (p: number) => {
      const d = wrap(p) * length;
      let l = 0,
        h = pts.length - 1;
      while (h - l > 1) {
        const m = (l + h) >> 1;
        if (cum[m] < d) l = m;
        else h = m;
      }
      const f = (d - cum[l]) / (cum[h] - cum[l] || 1);
      return { x: pts[l][0] + (pts[h][0] - pts[l][0]) * f, y: pts[l][1] + (pts[h][1] - pts[l][1]) * f };
    };

    const lap = (ms: number) => {
      const k = timingMarks.findIndex((x) => ms < x);
      if (ms < 0) return 0;
      if (k === -1) return 1;
      const start = timingMarks[k - 1] || 0;
      const t = 100 * k + (100 * (ms - start)) / (timingMarks[k] - start);
      const i = Math.min(299, Math.floor(t));
      return (progress[i] + (t - i) * (progress[i + 1] - progress[i])) / 1e5;
    };
    // Keep map proportions. Turn portrait-shaped circuits to use the width available.
    let best = null;
    for (let angle = -90; angle < 90; angle += 3) {
      const sin = Math.sin((angle * Math.PI) / 180),
        cos = Math.cos((angle * Math.PI) / 180);
      const rotate = (x: number, y: number) => ({ x: x * cos - y * sin, y: x * sin + y * cos });
      const transformed = pts.map(([x, y]) => rotate(x, y));
      const xs = transformed.map((p) => p.x),
        ys = transformed.map((p) => p.y),
        left = Math.min(...xs),
        top = Math.min(...ys);
      const width = Math.max(...xs) - left,
        height = Math.max(...ys) - top;
      const score = Math.min(1.8 / width, 1 / height) * (angle % 90 === 0 ? 1.055 : 1);
      if (!best || best.score < score) best = { left, top, width, height, rotate, score };
    }
    const onMap = (p: number) => {
      const q = at(p);
      return best!.rotate(q.x, q.y);
    };
    return { place, at: onMap, lap, length, ...best };
  }

  type Route = ReturnType<typeof course> & { road: Road };
  const routes = new Map<Track, Route>();
  function courseFor(track: Track) {
    if (!routes.has(track)) {
      const road = roadOf(track);
      const progress = Array.from({ length: 301 }, (_, i) => Math.round(road.after(i / 300) * 1e5));
      routes.set(track, { ...course({ ...track, progress }), road });
    }
    return routes.get(track)!;
  }
  const cache = new Map<string, { mask: Uint8Array; fg: string[]; point: (p: number) => Point }>();
  function trackLayer(g: Braille, route: Route) {
    const key = [paper, g.w, g.h, route.place].join("-");
    if (cache.has(key)) return cache.get(key)!;
    g.clear();
    const big = g.w > 400,
      compact = g.w <= 260;
    const margin = big ? 40 : compact ? Math.min(11, g.h * 0.15) : 15;
    const world = roadWorld(route),
      xx = world.nodes.map((v) => v.x),
      yy = world.nodes.map((v) => v.y);
    const x0 = Math.min(...xx),
      y0 = Math.min(...yy),
      width = Math.max(...xx) - x0,
      height = Math.max(...yy) - y0;
    const scale = Math.min((g.w - 2 * margin) / width, (g.h - 2 * margin) / height);
    const point = (p: number) => {
      const a = world.spot(p * L);
      return { x: g.w * 0.5 + (a.x - x0 - width * 0.5) * scale, y: g.h * 0.5 + (a.y - y0 - height * 0.5) * scale };
    };
    for (let y = 8; y < g.h - 2; y += big ? 28 : 22)
      for (let x = 10; x < g.w - 2; x += big ? 28 : 22) {
        g.line(x - 1, y, x + 1, y, shade[1]);
        g.line(x, y - 1, x, y + 1, shade[1]);
      }
    const samples = 2400,
      steps = [];
    for (let k = 0; k < samples; k++) {
      const p = k / samples,
        a = point(p),
        b = point(p + 0.0007);
      const theta = Math.atan2(b.y - a.y, b.x - a.x);
      steps.push({ x: a.x, y: a.y, nx: -Math.sin(theta), ny: Math.cos(theta), p });
    }
    // At dashboard size the two kerbs would touch across a hairpin. Trace
    // the centreline once with separate split marks and leave room for cars.
    if (g.w < 112 || g.h < 40) {
      for (const a of steps) g.set(Math.round(a.x), Math.round(a.y), shade[5]);
      for (const k of [0, 800, 1600]) {
        const a = steps[k];
        g.line(a.x - 1.7 * a.nx, a.y - 1.7 * a.ny, a.x + 1.7 * a.nx, a.y + 1.7 * a.ny, k ? sector : ink);
      }
      return save();
    }
    const narrow = route.place === "Jeddah" || route.place === "Monaco";
    const half = (big ? 5.0 : compact ? Math.min(1.7, g.h / 44) : 2.55) * (narrow ? 0.79 : 1);
    // Trace the ink in separate passes. Each curb is laid outside both edges before the asphalt.
    for (const a of steps) g.disc(a.x, a.y, half + (big ? 2.8 : 1.4), shade[1]);
    const edge = (s: Point & { nx: number; ny: number }, d: number, tone: string) =>
      g.set(Math.round(s.x + s.nx * d), Math.round(s.y + s.ny * d), tone);
    for (let i = 0; i < samples; i++) {
      const a = steps[i],
        b = steps[(i + samples - 23) % samples],
        z = steps[(i + 23) % samples];
      const turn = b.nx * z.ny - b.ny * z.nx;
      if (Math.abs(turn) > 0.18) {
        const d = Math.sign(turn);
        for (let j = 0; j < (big ? 3.5 : 2.5); j += 0.7)
          edge(a, d * (half + 1 + j), Math.floor(i / (big ? 9 : 16)) % 2 ? shade[7] : shade[5]);
      }
    }
    for (const a of steps) g.disc(a.x, a.y, half + 0.47, null);
    for (let i = 0; i < samples; i++) {
      const a = steps[i];
      if (big && i % 14 < 4) edge(a, 0, shade[4]);
      for (const side of [-1, 1]) {
        if (big && i % 3 !== 0) edge(a, side * (half - 1.3), shade[3]);
      }
    }
    for (let i = 0; i < samples; i++) {
      const a = steps[i];
      for (const side of [-1, 1]) {
        edge(a, side * half, shade[6]);
        if (big || i % 3 === 0) edge(a, side * (half - 0.55), shade[6]);
      }
    }
    for (let i = 0; i < samples; i++) {
      const a = steps[i],
        b = steps[(i + samples - 23) % samples],
        z = steps[(i + 23) % samples];
      const turn = b.nx * z.ny - b.ny * z.nx;
      if (Math.abs(turn) > 0.21) {
        const d = Math.sign(turn),
          v = Math.floor(i / (big ? 10 : 17)) % 2 ? shade[7] : shade[6];
        for (let j = 0.65; j < (big ? 3.15 : 1.55); j += 0.65) edge(a, d * (half + j), v);
      }
    }
    for (const k of [800, 1600]) {
      const a = steps[k],
        d = half + (big ? 5 : 3);
      for (let t = -d; t <= d; t++) edge(a, t, sector);
      for (const direction of [-1, 1]) g.disc(a.x + a.nx * d * direction, a.y + a.ny * d * direction, big ? 1.9 : 1, sector);
    }
    const a = steps[0];
    for (let j = -4; j < 4; j++) {
      for (let k = -Math.ceil(half + 3); k <= half + 3; k++)
        g.set(Math.round(a.x + a.nx * k + a.ny * j), Math.round(a.y + a.ny * k - a.nx * j), ((j >> 1) + (k >> 1)) % 2 ? ink : null);
    }
    // The surface, in every other dot of the ground's own texture, in cells nothing else has inked. NO_COLOR leaves it out with the rest.
    const open = g.mask.map((m) => +!m),
      surface = paper ? "#bcbcb6" : "#1b2024",
      inside = half - 0.6;
    for (const a of steps)
      for (let x = Math.floor(a.x - inside); x <= a.x + inside; x++)
        for (let y = Math.floor(a.y - inside); y <= a.y + inside; y++)
          if ((dense || ((x + y) & 1) === 0) && (x - a.x) ** 2 + (y - a.y) ** 2 <= inside * inside && x >= 0 && y >= 0 && x < g.w && y < g.h) {
            const cell = (y >> 2) * g.cols + (x >> 1);
            // In braille the track's own cells fill their empty dots too, in the ink they already have.
            if (open[cell]) g.set(x, y, surface);
            else if (dense) g.mask[cell] |= bits[((y & 3) << 1) + (x & 1)];
          }
    return save();

    function save() {
      const layer = { mask: g.mask.slice(), fg: g.fg.slice(), point };
      if (cache.size >= 8) cache.delete(cache.keys().next().value!);
      cache.set(key, layer);
      return layer;
    }
  }

  // The clock slows down near the side-by-side moments. Scoreboard and cars always share one clock.
  const moves = demo.turns.map(({ at, order }, i) => {
    const before = i ? demo.turns[i - 1].order : demo.grid;
    const slot = order.findIndex((id, j) => id !== before[j]);
    return { time: 0, at, slot, attacker: order[slot], defender: before[slot], order, before };
  });
  const filmTime = (ms: number) =>
    ms <= 0
      ? ms
      : ms * 1.69 +
        moves.reduce((v, m) => v + (illustrated ? 1710 : Math.min(1710, 8500 / moves.length)) * ease((ms - m.at + 950) / 1900), 0);
  demo.ms = filmTime(originalDuration);
  for (const m of moves) m.time = filmTime(m.at);
  function raceTime(ms: number) {
    if (ms <= 0) return ms;
    if (ms >= demo.ms) return originalDuration;
    let a = 0,
      b = originalDuration;
    for (let n = 0; n < 32; n++) {
      const mid = (a + b) / 2;
      if (filmTime(mid) < ms) a = mid;
      else b = mid;
    }
    return b;
  }
  type World = ReturnType<typeof makeWorld>;
  const roadTable = new WeakMap<Route, World>();
  function roadWorld(route: Route) {
    const value = roadTable.get(route);
    if (value) return value;
    const world = makeWorld(route);
    roadTable.set(route, world);
    return world;
  }
  function makeWorld(route: Route) {
    // Smooth the surveyed line in arc length, then measure it again so cars never pivot at vertices.
    const count = 3600;
    let path = Array.from({ length: count }, (_, i) => route.at(i / count));
    for (const radius of [15, 12, 8]) {
      path = path.map((_, i) => {
        let x = 0,
          y = 0;
        for (let j = -radius; j <= radius; j++) {
          const p = path[(i + j + count) % count];
          x += p.x;
          y += p.y;
        }
        return { x: x / (radius * 2 + 1), y: y / (radius * 2 + 1) };
      });
    }
    // A leg that doubles back within a hairpin needs room for the inner kerbs at this
    // exaggerated car scale. Relax just those neighbouring bends before measuring the line.
    const unit = route.length / L;
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      const changes = path.map((p, i) => {
        let nearest = 15.3 * unit,
          x = 0,
          y = 0;
        for (let j = 38; j < 310; j += 2) {
          for (const idx of [(i + j) % count, (i + count - j) % count]) {
            const q = path[idx],
              dx = p.x - q.x,
              dy = p.y - q.y;
            const dd = dx * dx + dy * dy;
            if (dd < nearest * nearest && dd > 0.00001) {
              moved = true;
              nearest = Math.sqrt(dd);
              const f = (0.47 * (15.3 * unit - nearest)) / nearest;
              x = dx * f;
              y = dy * f;
            }
          }
        }
        return { x, y };
      });
      if (!moved) break;
      path = path.map((p, i) => {
        let dx = 0,
          dy = 0;
        for (let k = -14; k <= 14; k++) {
          const move = changes[(i + count + k) % count],
            weight = (15 - Math.abs(k)) / 225;
          dx += move.x * weight;
          dy += move.y * weight;
        }
        return { x: p.x + dx, y: p.y + dy };
      });
    }
    const lengths = [0];
    for (let i = 0; i < count; i++) {
      const a = path[i],
        b = path[(i + 1) % count];
      lengths.push(lengths[i] + Math.hypot(a.x - b.x, a.y - b.y));
    }
    const ratio = L / lengths[count],
      nodes: Node[] = [];
    let n = 0;
    for (let i = 0; i < count; i++) {
      const d = (i * 0.5) / ratio;
      while (lengths[n + 1] < d) n++;
      const p = pointMix(path[n], path[(n + 1) % count], (d - lengths[n]) / (lengths[n + 1] - lengths[n] || 1));
      nodes.push({ a: 0, k: 0, x: p.x * ratio, y: p.y * ratio });
    }
    for (let i = 0; i < count; i++) {
      const q = nodes[(i + 1) % count],
        p = nodes[(i + count - 1) % count];
      nodes[i].a = Math.atan2(q.y - p.y, q.x - p.x);
    }
    for (let i = 0; i < count; i++) {
      const q = nodes[(i + 6) % count],
        p = nodes[(i + count - 6) % count];
      nodes[i].k = angleDiff(q.a, p.a) / 6;
    }
    function spot(d: number) {
      const t = wrap(d * 2, count),
        i = t | 0,
        f = t - i;
      const a = nodes[i],
        b = nodes[(i + 1) % count];
      let da = b.a - a.a;
      if (da > Math.PI) da -= tau;
      if (da < -Math.PI) da += tau;
      return { x: mix(a.x, b.x, f), y: mix(a.y, b.y, f), a: a.a + da * f, k: mix(a.k, b.k, f) };
    }
    const side = (d: number, v: number) => {
      const p = spot(d);
      return { x: p.x - Math.sin(p.a) * v, y: p.y + Math.cos(p.a) * v, a: p.a, k: p.k };
    };
    const lap = (ms: number) => {
      if (ms <= 0) return 0;
      if (ms >= originalDuration) return L;
      // Use the source replay's corner speed profile, smoothed over a few frames.
      return ((route.lap(ms) * 4 + route.lap(ms - 45) + route.lap(ms + 45)) * L) / 6;
    };
    const head = (ms: number) => lap(ms) - 3.85 * (1 - ease(ms / 720)) - 0.5 * LEN * ease((ms - originalDuration + 520) / 520);
    const passes = moves.map((m, i) => {
      const d = head(m.at) - 8.4 * (m.slot + 0.5);
      let curve = 0;
      for (let j = -15; j <= 22; j += 2) curve += spot(d + j).k;
      return { ...m, side: Math.abs(curve) > 0.035 ? Math.sign(curve) : i % 2 ? 1 : -1 };
    });
    const world = { fixed: new Map<string, Tripod>(), spot, side, nodes, head, passes, ratio, road: route.road };

    return world;
  }
  function activeMove(world: World, t: number) {
    return world.passes.find((m) => Math.abs(t - m.at) < 970);
  }
  function poses(world: World, ms: number) {
    const t = clamp(ms, 0, originalDuration),
      head = world.head(t);
    if (!illustrated) return recordedCars(world, t, head);
    const moving = ease(t / 920);
    const event = activeMove(world, t);
    const order = event?.before || moves.findLast((m) => t >= m.at)?.order || demo.grid;
    const phase = event ? ease(0.5 + (t - event.at) / 1410) : 0;
    const bend = Math.abs(world.spot(head - 7).k);
    const gap = 8.94 + 0.32 * Math.tanh(bend * 24) + 0.46 * Math.sin(t / 561);
    const slots = [head, head - gap, head - 2 * gap - 0.74 * Math.sin(t / 681)];
    return [0, 1, 2].map((id) => {
      const slot = order.indexOf(id),
        next = event ? event.order.indexOf(id) : slot;
      const d = mix(slots[slot], slots[next], phase);
      const pass = event && next !== slot;
      const split = pass ? 1 - ease((Math.abs(t - event.at) - 420) / 535) : 0;
      const lane = pass ? (id === event.attacker ? event.side : -event.side) * 1.94 : 0;
      const line = (dist: number) => {
        const now = world.spot(dist),
          before = world.spot(dist - 13),
          ahead = world.spot(dist + 12);
        // Move out before turn-in, clip the apex, then open the steering.
        const clip = Math.tanh(18 * now.k);
        const wide = Math.tanh(17 * (ahead.k + before.k));
        const racing = 1.42 * clip - 0.82 * wide + 0.42 * Math.sin(t / 531 + id * 2);
        const gridSide = demo.grid.indexOf(id) % 2 ? 1.95 : -1.95;
        const v = mix(gridSide, mix(racing, lane, split), moving);
        return { ...world.side(dist, v), v };
      };
      const position = line(d),
        p = line(d - 1.55),
        q = line(d + 1.55);
      const steering = Math.atan2(q.y - p.y, q.x - p.x);
      const slip = 0.102 * Math.tanh(world.spot(d - 3.4).k * 26) * moving;
      const yaw = pass ? -0.088 * lane * Math.sin(((t - event.at) * Math.PI) / 890) * Math.sin(Math.PI * split) : 0;
      return {
        ...position,
        id,
        d,
        a: steering + slip + yaw,
        slip,
        brake: Math.abs(world.spot(d + 8).k) > 0.041 && Math.abs(position.k) < 0.066,
      };
    });
  }

  // Let Lines settle brief changes in order on a busy board. Use its continuous
  // fractional places to drive the same steering geometry and gap as the illustration.
  function recordedCars(world: World, t: number, head: number) {
    const native = posesAt(plan, world.road, t);
    const front = Math.max(...native.map((p) => p.lap));
    const moving = ease(t / 920);
    return native.map((p) => {
      const id = p.car;
      const d = head - (front - p.lap) * 900;
      const v = p.side * 0.69;
      const line = world.side(d, v);
      const slip = p.slide * 0.72 * moving;
      return { ...line, id, d, a: line.a + slip, v, slip, brake: p.braking };
    });
  }
  const sceneOf = (t: number) => (t < 0 ? sceneAt(plan.replay, plan, t + OUT_MS) : sceneAt(plan.replay, plan, t, { still: true }));
  /** The models in the order of the board's rows at a moment of the film: the very scene that frame() draws its board from. */
  const boardAt = (ms: number): number[] => sceneOf(raceTime(ms)).cars.map((c) => c.car);
  type State = ReturnType<typeof stateAt>;
  function stateAt(route: Route, ms: number) {
    const t = raceTime(ms);
    const world = roadWorld(route),
      cars = poses(world, t);
    const scene = sceneOf(t);
    return {
      route,
      world,
      t,
      at: ms,
      done: ms >= demo.ms,
      scene,
      cars,
      order: scene.cars.map((c) => c.car),
      event: activeMove(world, t),
    };
  }
  // CAMERAS
  // A hard cut changes the position of the lens, never the position of a car.
  // Cameras that pan over a bend keep their north fixed so the change of heading remains visible.
  const cuts: Cut[] = illustrated
    ? [
        [0, "Grid"],
        [1690, "Trackside"],
        [3700, "Duel", 0],
        [7520, "Apex"],
        [9370, "Duel", 1],
        [13550, "Aerial"],
        [16600, "Duel", 2],
        [21350, "Sweep"],
        [23560, "Duel", 3],
        [28050, "Chase"],
        [31250, "Trackside"],
        [33650, "Duel", 4],
        [38650, "Finish"],
      ]
    : direct();
  function direct() {
    // Hold the camera on a close pass. When several happen in quick succession,
    // keep both cars in frame rather than cutting on every change to the board.
    const end = demo.ms,
      finish = Math.max(0, end - 3050);
    const schedule: Cut[] = [[0, "Grid"]];
    let cursor = Math.min(1780, finish);
    const variety = ["Trackside", "Apex", "Aerial", "Chase", "Sweep"];
    let k = 0;
    function fill(until: number) {
      if (until - cursor < 990) return;
      const count = Math.max(1, Math.round((until - cursor) / 3250));
      for (let j = 0; j < count; j++) schedule.push([mix(cursor, until, j / count), variety[k++ % variety.length]]);
      cursor = until;
    }
    for (const [index, m] of moves.entries()) {
      if (m.time < cursor + 560 || m.time > finish - 700) continue;
      fill(Math.max(cursor, m.time - 1990));
      schedule.push([cursor, "Duel", index]);
      cursor = Math.min(m.time + 1880, finish);
    }
    fill(finish);
    if (end > 0) schedule.push([finish, "Finish"]);
    return schedule;
  }
  // Fit a fixed camera to the entry, apex and exit of this section. On a long straight
  // it pans with the field for the part that would otherwise leave the shot.
  function trackside(world: World, from: number, end: number, ratio: number) {
    const cameras = world.fixed,
      key = [from, end, ratio].join("-");
    if (cameras.has(key)) return cameras.get(key)!;
    const midpoints = [],
      all = [];
    for (let j = 0; j <= 55; j++) {
      const cars = poses(world, raceTime(mix(from, end, j / 55)));
      midpoints.push(world.spot(cars.reduce((d, c) => d + c.d, 0) / cars.length));
      all.push(...cars);
    }
    const a = midpoints[0],
      b = midpoints.at(-1)!;
    const main = Math.atan2(b.y - a.y, b.x - a.x);
    let best: Tripod = { across: Infinity, center: a, angle: 0, d: 0 };
    for (let i = -30; i <= 30; i++) {
      const angle = main + (i * Math.PI) / 60,
        c = Math.cos(angle),
        v = Math.sin(angle);
      let left = Infinity,
        right = -Infinity,
        top = Infinity,
        bottom = -Infinity;
      for (const p of all) {
        const x = p.x * c + p.y * v,
          y = p.y * c - p.x * v;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
      const across = Math.max((bottom - top + 11) * ratio, right - left + 11);
      if (across < best.across) {
        const x = 0.5 * (left + right),
          y = 0.5 * (top + bottom);
        best = { d: 0, across, angle, center: { x: x * c - y * v, y: x * v + y * c } };
      }
    }
    best.d = world.head(raceTime((from + end) / 2)) - 9;
    cameras.set(key, best);
    return best;
  }
  /** For each circuit, cut and shape of screen: whether the last shot, as it was approved, would end with the winner not whole in it. */
  const outs = new WeakMap<Route, Map<string, boolean>>();
  function winnerOut(s: State, i: number, end: number, mode: CameraMode, selected: number, ratio: number): boolean {
    const key = `${i} ${mode} ${selected} ${ratio}`;
    let seen = outs.get(s.route);
    if (!seen) outs.set(s.route, (seen = new Map()));
    let out = seen.get(key);
    if (out === undefined) {
      const last = stateAt(s.route, end);
      const view = lens(last, mode, selected, ratio, true) as Shot;
      const car = last.cars[last.scene.cars[0]!.car]!,
        ax = Math.cos(view.angle),
        ay = Math.sin(view.angle),
        x = car.x - view.center.x,
        y = car.y - view.center.y;
      // The car's own size, turned as it points, as the duel's shot measures it: 3.1 from its middle to either end, and 1.2 to a side.
      const c = Math.abs(Math.cos(car.a - view.angle)),
        v = Math.abs(Math.sin(car.a - view.angle));
      out = 2 * (Math.abs(x * ax + y * ay) + 3.1 * c + 1.2 * v) > view.across || ratio * 2 * (Math.abs(-x * ay + y * ax) + 3.1 * v + 1.2 * c) > view.across;
      seen.set(key, out);
    }
    return out;
  }
  function lens(s: State, mode: CameraMode, selected: number, ratio: number, approved = false): Shot | { shot: string; map: true } {
    const { cars, world, t, at } = s;
    const i = cuts.findLastIndex(([from]) => from <= Math.max(0, at));
    const [from, kind, n = 0] = cuts[i],
      end = cuts[i + 1]?.[0] || demo.ms;
    const f = clamp((at - from) / (end - from || 1), 0, 1);
    const lead = cars.reduce((a, b) => (a.d > b.d ? a : b));
    const mid = cars.reduce((sum, p) => sum + p.d, 0) / cars.length;
    const midTime = raceTime((from + end) * 0.5);
    const direction = (d: number, len = 9) => {
      const a = world.spot(d - len),
        b = world.spot(d + len);
      return Math.atan2(b.y - a.y, b.x - a.x);
    };
    const shot = mode === "circuit" ? "Aerial" : mode === "focus" ? "Follow" : mode === "chase" ? "Chase" : kind;
    // The winner is whole in the last picture. Where the shot as it was approved has them there, it is that shot, cell for cell.
    // Where it would not, a long field among them, it keeps nearer the front and closes on the winner alone.
    const many = shot === "Finish" && !approved && winnerOut(s, i, end, mode, selected, ratio);
    if (shot === "Aerial") return { map: true, shot };
    let d = mid,
      center: Point = world.spot(d),
      angle = direction(d),
      across = 34;
    if (shot === "Follow") {
      const hero = cars[selected];
      d = hero.d;
      center = hero;
      angle = hero.a;
      across = LEN * Math.max(1, grid.cols / 120, ((grid.cols / grid.rows) * 22) / 120);
    } else if (shot === "Trackside") {
      const tripod = trackside(world, from, end, ratio);
      const fixed = clamp(1 - (tripod.across - 70) / 60, 0, 1);
      center = pointMix(center, tripod.center, fixed);
      angle = tripod.angle;
      across = mix(46, tripod.across, fixed);
      d = mix(d, tripod.d, fixed);
    } else if (shot === "Grid" || shot === "Finish") {
      const start = shot === "Grid",
        push = ease(f);
      d = mid + (start ? 1.8 : 1.0);
      if (!start && many) d = Math.max(d, lead.d - 16);
      const tangent = direction(d, 12);
      angle = tangent + (start ? 0.33 - 0.31 * push : -0.33 + 0.43 * push);
      center = world.spot(d);
      across = start ? 31 + 7 * push : 40 - 10 * push;
      if (!start) {
        const track = world.spot(L);
        const aim = pointMix(world.spot(d), track, 0.58 * ease((f - 0.87) / 0.13));
        center = aim;
        across -= 6 * ease((f - 0.78) / 0.22);
      }
    } else if (shot === "Duel") {
      const m = world.passes[n],
        a = cars[m.attacker],
        b = cars[m.defender],
        both = pointMix(a, b, 0.5);
      d = (a.d + b.d) * 0.5;
      // A pan from the overtaker's rear quarter to the exit of the turn.
      const sign = n % 2 ? -1 : 1;
      const key = world.head(m.at) - 9 * (m.slot + 0.5);
      const travel = direction(key, 7);
      const current = direction(d, 15);
      angle = travel + sign * (0.49 - 0.55 * ease(f));
      if (n === 1 || n === 3) angle = current + sign * (0.59 - 0.74 * ease(f));
      center = pointMix(both, world.spot(d), 0.21);
      const reveal = Math.sin(f * Math.PI);
      across = 27 - (n === 4 ? 7.6 : n === 2 ? 6.9 : 6.0) * reveal;
      // Use the height of the narrow race pane to bring the pair closer.
      // The same two bounding boxes below still keep both wings in frame.
      across -= 6 * reveal * clamp((1.65 - ratio) / 0.55, 0, 1);
      const ax = Math.cos(angle),
        ay = Math.sin(angle);
      for (const car of [a, b]) {
        const along = (car.x - center.x) * ax + (car.y - center.y) * ay;
        const side = -(car.x - center.x) * ay + (car.y - center.y) * ax;
        const c = Math.abs(Math.cos(car.a - angle)),
          v = Math.abs(Math.sin(car.a - angle));
        across = Math.max(
          across,
          2 * (Math.abs(along) + 3.1 * c + 1.2 * v + 0.72),
          ratio * 2 * (Math.abs(side) + 3.1 * v + 1.2 * c + 0.76),
        );
      }
    } else if (shot === "Chase") {
      const hero = cars[mode === "chase" ? selected : (s.order[1] ?? s.order[0])];
      center = pointMix(hero, world.spot(hero.d + 5), 0.46);
      d = hero.d + 2;
      angle = direction(d, 6) + 0.21;
      across = mode === "chase" ? 21.5 : 18.9 + 3.2 * ease(f);
    } else {
      const anchor = world.head(midTime) - 9;
      angle = direction(anchor, 16) + (shot === "Apex" ? 0.55 : -0.54);
      const tail = cars.reduce((a, b) => (a.d < b.d ? a : b));
      center = pointMix(pointMix(lead, tail, 0.5), world.spot(mid), 0.32);
      across = shot === "Sweep" ? 51 - 15 * ease(f) : 34 + 6 * f;
    }
    if (!["Follow", "Duel", "Chase"].includes(shot) && !(shot === "Finish" && f > (many ? 0.95 : 0.8))) {
      const ax = Math.cos(angle),
        ay = Math.sin(angle);
      const close = across;
      for (const car of cars) {
        const x = car.x - center.x,
          y = car.y - center.y;
        across = Math.max(across, 2 * (Math.abs(x * ax + y * ay) + 3.9), ratio * 2 * (Math.abs(-x * ay + y * ax) + 3.9));
      }
      // From the whole field to the winner the lens closes in, and does not cut.
      if (shot === "Finish" && many) across = close * (across / close) ** (1 - ease((f - 0.35) / 0.6));
    }
    return { angle, center, d, across, shot: shot === "Grid" && at > 0 ? "Launch" : shot, ...(many ? { mended: true } : {}) };
  }
  type Projection = ReturnType<typeof project>;
  function project(g: Braille, view: Shot) {
    const { angle, center, d, across } = view;
    const scale = g.w / across,
      c = Math.cos(angle),
      si = Math.sin(angle);
    const xy = (o: Point) => ({
      x: g.w / 2 + ((o.x - center.x) * c + (o.y - center.y) * si) * scale,
      y: g.h / 2 + ((o.y - center.y) * c - (o.x - center.x) * si) * scale,
    });
    return { d, scale, angle, xy, c, si, center };
  }
  // ROAD
  // Road coordinates are measured from the line and the nearest point on the circuit.
  // Both the kerbs and the chequered grid stay fixed to the ground as the lens moves.
  let drawPriority = new Uint8Array(0);
  function asphalt(g: Braille, world: World, cam: Projection, blocks?: Blocks) {
    const { d, scale, angle, xy } = cam,
      w = g.w,
      h = g.h,
      inv = 1 / scale;
    const reach = Math.ceil(Math.hypot(w, h) * inv * 0.72 + 17);
    // On hairpins the next stretch can re-enter the shot. Extend the geometry until
    // both clipped ends are beyond the corner of the camera, including the run-off.
    const needed = Math.hypot(w, h) * inv * 0.5 + 11;
    function farEnough(i: number) {
      const p = xy(world.nodes[wrap(i, world.nodes.length)]);
      return Math.hypot(p.x - w * 0.5, p.y - h * 0.5) * inv > needed;
    }
    let base = Math.round(d * 2) - 2 * reach,
      limit = Math.round(d * 2) + 2 * reach;
    while (!farEnough(base) && base > d * 2 - L) base -= 12;
    while (!farEnough(limit) && limit < d * 2 + L) limit += 12;
    const N = limit - base + 1;
    const xx = new Float32Array(N),
      yy = new Float32Array(N),
      uu = new Float32Array(N),
      vv = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const node = world.nodes[wrap(base + i, world.nodes.length)],
        p = xy(node);
      xx[i] = p.x;
      yy[i] = p.y;
      uu[i] = Math.cos(node.a - angle);
      vv[i] = Math.sin(node.a - angle);
    }
    g.clear();
    if (drawPriority.length < g.mask.length) drawPriority = new Uint8Array(g.mask.length);
    else drawPriority.fill(0);
    const road = paper
      ? [
          "#bcbcb6",
          "#a7aba6",
          "#8a8d88",
          "#7a8178",
          "#535650",
          "#2f3330",
          "#151715",
          "#b72720",
          "#76241c",
          "#9ca89a",
          "#b7bdb1",
          "#d2d4ca",
        ]
      : [
          "#1b2024",
          "#2c3237",
          "#3c434a",
          "#50575d",
          "#697278",
          "#9da3a9",
          "#c4cbd0",
          "#ed5748",
          "#ac413b",
          "#263e34",
          "#1b3028",
          "#14211e",
        ];
    // Nearest segment per small tile, refined along its tangent per dot.
    const tile = blocks ? 4 : 8;
    for (let by = 0; by < h; by += tile)
      for (let bx = 0; bx < w; bx += tile) {
        const tx = bx + tile / 2,
          ty = by + tile / 2;
        let k = 0,
          dist = Infinity;
        for (let i = 0; i < N; i += 3) {
          const a = tx - xx[i],
            b = ty - yy[i],
            r = a * a + b * b;
          if (r < dist) {
            dist = r;
            k = i;
          }
        }
        const start = Math.max(0, k - 3),
          end = Math.min(N - 1, k + 3);
        for (let i = start; i <= end; i++) {
          const a = tx - xx[i],
            b = ty - yy[i],
            r = a * a + b * b;
          if (r < dist) {
            dist = r;
            k = i;
          }
        }
        const bx1 = Math.min(w, bx + tile),
          by1 = Math.min(h, by + tile),
          cc = uu[k],
          ss = vv[k];
        for (let y = by; y < by1; y++)
          for (let x = bx; x < bx1; x++) {
            const ax = x + 0.5,
              ay = y + 0.5;
            let i = k + Math.round(2 * ((ax - xx[k]) * cc + (ay - yy[k]) * ss) * inv);
            if (i < 0 || i >= N) {
              if (blocks) {
                blocks.samples[y * w + x] = blocks.track.trim[3];
                continue;
              }
              const value = rand(x, y);
              if (value < 20 && ((x + y) & 1) === 0) g.set(x, y, road[value < 4 ? 9 : 10]);
              continue;
            }
            if (blocks) {
              // Refine the tangent estimate at tight turns before sampling
              // either side of the painted kerb.
              const step = Math.round(2 * ((ax - xx[i]) * uu[i] + (ay - yy[i]) * vv[i]) * inv);
              i = clamp(i + step, 0, N - 1);
            }
            let dx = ax - xx[i],
              dy = ay - yy[i];
            const along = (dx * uu[i] + dy * vv[i]) * inv;
            const off = (dy * uu[i] - dx * vv[i]) * inv;
            const abs = Math.abs(off),
              edge = abs - HALF;
            const a = (base + i) * 0.5 + along,
              side = off < 0 ? -1 : 1;
            const line = a > L / 2 ? a - L : a;
            if (blocks) {
              const field = edge < 3 ? 0 : blocks.track.field(
                cam.center.x + ((ax - w / 2) * cam.c - (ay - h / 2) * cam.si) * inv,
                cam.center.y + ((ay - h / 2) * cam.c + (ax - w / 2) * cam.si) * inv,
              );
              // Choose one bend for a complete set of chevrons. A clipped
              // arrow at the inside of a hairpin looks like a stray car.
              const section = Math.round((a + 1) / 12) * 24 - 2;
              const bend = world.nodes[wrap(section, world.nodes.length)].k;
              blocks.samples[y * w + x] = blocks.track.sample(a, line, off, edge, field, inv, bend);
              continue;
            }
            const noise = rand(Math.floor(a * 8), Math.floor(off * 8));
            let v = -1,
              priority = 1;
            if (edge < -0.13) {
              // The tarmac in every other dot, with pairs of worn tyre lines and small flecks.
              if (dense ? noise < DENSE.tarmac : noise < 160 && ((x + y) & 1) === 0) v = 0;
              if (abs > 3.8 && noise < 24 && ((x + y) & 1) === 0) v = 0;
              if (Math.abs(abs - 1.2) < 0.15 && noise < 45) v = 0;
              if (Math.abs(line) < 0.82) {
                if ((Math.floor((line + 0.82) / 0.41) + Math.floor((off + HALF) / 0.41)) % 2 === 0) {
                  v = 6;
                  priority = 6;
                } else v = -1;
              } else if (line < -1.2 && line > -58) {
                const box = -line - 1.2 - (off > 0 ? 8.94 : 0);
                if (box >= 0) {
                  const u = box % 17.88,
                    t = Math.abs(abs - 1.95);
                  if ((u < 0.13 && t < 1.45) || (u < 2.35 && Math.abs(t - 1.45) < 0.07)) {
                    v = 4;
                    priority = 4;
                  }
                }
              } else if (Math.abs(a - 600) < 0.11 || Math.abs(a - 1200) < 0.11) {
                v = 5;
                priority = 4;
              } else if (abs > 4.72 && abs < 4.82 && Math.floor((a + L) * 0.52) % 5 === 0) v = 3;
            } else if (edge < 0.03) {
              v = 6;
              priority = 7;
            } else if (edge < 0.19) {
              v = 2;
              priority = 2;
            } else if (edge < 1.02) {
              const red = Math.floor((a + side * edge * 0.45 + L) * 0.8) & 1;
              if (noise > 15) {
                v = red ? (edge > 0.83 ? 8 : 7) : edge > 0.83 ? 4 : 6;
                priority = red ? 6 : 5;
              }
            } else if (edge < 1.15) {
              v = 4;
              priority = 4;
            } else if (edge < 2.34) {
              const hatch = Math.floor((a + off * 0.7) * 6);
              if ((hatch & 7) < 2) v = 2;
              else if (noise < 48) v = 1;
            } else if (edge < 2.65) {
              v = edge < 2.45 ? 4 : 1;
              priority = 3;
            } else if (edge < 3.06) {
              if (edge < 2.74 || edge > 2.95) v = 3;
              if (Math.floor(a * 4) & 7) {
                if (v < 0 && noise < 42) v = 1;
              } else {
                v = 5;
                priority = 4;
              }
            } else {
              if (dense ? noise < DENSE.grass : noise < 100 && ((x + y) & 1) === 0) v = noise < 8 ? 9 : 10;
              if ((Math.floor((a + off) * 1.55) & 7) === 0 && noise < 95) v = 11;
            }
            if (v < 0) continue;
            const idx = (y >> 2) * g.cols + (x >> 1);
            if (priority > drawPriority[idx] + 1) g.mask[idx] = 0;
            else if (priority + 1 < drawPriority[idx]) continue;
            if (priority >= drawPriority[idx]) {
              g.fg[idx] = road[v];
              drawPriority[idx] = priority;
            }
            g.mask[idx] |= bits[((y & 3) << 1) + (x & 1)];
          }
      }
  }
  function wheelMarks(g: Braille, cam: Projection, s: State, p: State["cars"][number]) {
    if (s.at <= 0 || s.done || still) return;
    const len = LEN * cam.scale;
    for (let i = 1; i <= 24; i++) {
      const back = i * 0.152;
      const fade = i < 6 ? 2 : i < 14 ? 1 : 0;
      for (const side of [-1, 1]) {
        const at = s.world.side(p.d - LEN * 0.44 - back, p.v + side * 0.78);
        const pt = cam.xy(at);
        const smoke = rand(i, p.id);
        if (i % 3 || smoke > 110)
          g.disc(pt.x, pt.y, Math.max(0.79, 0.011 * len), p.brake ? shade[2] : (trail[p.id]?.[fade] ?? teams[p.id]));
        if (p.brake && i > 5 && smoke > 101) {
          g.disc(pt.x + ((smoke & 7) - 4) * 0.3, pt.y + (((smoke >> 3) & 7) - 4) * 0.42, 1, shade[i < 13 ? 3 : 1]);
        }
      }
    }
  }
  function racingView(g: Braille, s: State, view: Shot, blocks?: Blocks) {
    const cam = project(g, view);
    asphalt(g, s.world, cam, blocks);
    const cars = [];
    if (blocks) blocks.begin();
    else for (const p of s.cars) wheelMarks(g, cam, s, p);
    for (const p of s.cars) {
      const v = cam.xy(p);
      const hero = view.shot === "Follow" && p.id === follow;
      const angle = p.a - cam.angle, len = LEN * cam.scale;
      if (blocks) {
        const car = carShape(p.id, v.x, v.y, angle, len);
        cars.push(car);
      } else {
        const fixed = hero && g.cols >= 120 && g.rows >= 22;
        cars.push(carbonAt(g, carPal[p.id], p.id, v.x, v.y, angle, len, p.brake, fixed, dense));
      }
    }
    if (blocks) {
      for (const car of cars) {
        const p = s.cars[car.id];
        if (s.at > 0 && !s.done && !still) {
          for (const side of [-1, 1]) {
            const path = (back: number) => cam.xy(s.world.side(p.d - LEN * 0.37 - back, p.v + side * 0.78));
            let prev = path(0);
            for (let j = 1; j <= 10; j++) {
              const next = path(j * 0.34);
              blocks.trail(prev, next, car, p.brake, j);
              prev = next;
            }
          }
        }
        blocks.shadow(car);
      }
      for (const car of cars) blocks.car(car, s.cars[car.id].brake, view.shot === "Follow" && car.id === follow);
    }
    return cars;
  }
  // MAP
  // An equal-time pass on an enlarged map must not make the other car go backwards.
  // Blend each change over enough distance that forward travel always exceeds the gap change.
  function mapPosition(s: State, id: number) {
    const head = s.world.head(s.t),
      space = 38;
    if (!illustrated) {
      const p = s.cars[id];
      return { distance: head - (head - p.d) * 3.2, side: p.v * 0.55 };
    }
    let distance = head - space * demo.grid.indexOf(id),
      side = 0;
    for (const m of s.world.passes) {
      const sign = id === m.attacker ? 1 : id === m.defender ? -1 : 0;
      if (!sign) continue;
      const v = (head - s.world.head(m.at)) / space;
      distance += sign * space * ease(0.5 + v * 0.5);
      side += sign * m.side * (1 - ease((Math.abs(v) - 0.19) / 0.6));
    }
    return { distance, side };
  }
  function aerial(g: Braille, s: State, route: Route, blocks?: Blocks) {
    const layer = trackLayer(g, route);
    if (blocks) blocks.circuit(layer.point, sector, ink);
    else {
      g.mask.set(layer.mask);
      g.fg = layer.fg.slice();
    }
    const large = g.w > 400;
    const len = large ? 23 : g.w <= 260 ? Math.min(10, g.h / 6, g.w / 13) : 14;
    const all = [];
    for (const car of s.cars) {
      const { distance, side } = mapPosition(s, car.id),
        u = distance / L;
      const a = layer.point(u),
        before = layer.point(u - 0.003),
        after = layer.point(u + 0.003);
      const ang = Math.atan2(after.y - before.y, after.x - before.x);
      const offset = side * len * 0.265;
      const x = a.x - Math.sin(ang) * offset,
        y = a.y + Math.cos(ang) * offset;
      all.push({ length: len, x, y, ang, id: car.id, distance });
    }
    // Below a dot per metre, a hairpin or two cars abreast can land on the
    // same cell. Separate the enlarged markers locally in dot coordinates,
    // without changing anyone's lap, timing, rank or close-up position.
    if (!large) {
      const room = Math.min(6, len * 0.74);
      for (let step = 0; step < 6; step++)
        for (let i = 0; i < all.length; i++)
          for (let j = i + 1; j < all.length; j++) {
            const a = all[i],
              b = all[j];
            const dx = b.x - a.x,
              dy = b.y - a.y;
            const gap = Math.hypot(dx, dy);
            if (gap >= room) continue;
            const shift = (room - gap) * 0.5;
            const u = gap ? dx / gap : Math.cos(a.ang),
              v = gap ? dy / gap : Math.sin(a.ang);
            a.x -= u * shift;
            a.y -= v * shift;
            b.x += u * shift;
            b.y += v * shift;
          }
    }
    for (const car of all) {
      let length = len;
      for (const other of all) {
        if (other === car) continue;
        const dx = other.x - car.x,
          dy = other.y - car.y;
        const along = Math.abs(dx * Math.cos(car.ang) + dy * Math.sin(car.ang));
        const across = Math.abs(dy * Math.cos(car.ang) - dx * Math.sin(car.ang));
        length = Math.min(length, Math.max(along, across * 2.2) * 0.95);
      }
      car.length = Math.max(0.57 * len, length);
      if (!blocks) g.disc(car.x, car.y, 0.51 * car.length, null);
    }
    const result = [];
    for (const p of all.sort((a, b) => a.distance - b.distance)) {
      if (blocks) {
        const car = carShape(p.id, p.x, p.y, p.ang, p.length);
        if (large) blocks.car(car, false, false);
        else blocks.marker(car);
        result.push(car);
        continue;
      }
      const car = carbonAt(g, carPal[p.id], p.id, p.x, p.y, p.ang, p.length);
      if (!large) g.disc(p.x, p.y, Math.min(3.2, Math.max(g.w < 112 ? 1.55 : 2.2, 0.24 * p.length)), teams[p.id]);
      result.push(car);
    }
    return result;
  }

  let surfaces = new WeakMap<Braille, Blocks>();
  let currentLook: Look | undefined;
  const grids = new Map<string, Braille>();
  function frame({ columns, rows, track, at, look, camera = "director", selected = 0, reduced = false, blocks = false, dots = false }: FrameOptions) {
    const key = columns + "x" + rows;
    if (!grids.has(key)) {
      if (grids.size >= 4) grids.delete(grids.keys().next().value!);
      grids.set(key, new Braille(columns, rows));
    }
    grid = grids.get(key)!;
    if (look !== currentLook) {
      surfaces = new WeakMap();
      palette(look);
      currentLook = look;
    }
    follow = selected;
    still = reduced;
    const route = courseFor(track);
    const state = stateAt(route, at);
    const view = lens(state, camera, follow, grid.w / grid.h);
    let art = blocks || dots ? surfaces.get(grid) : undefined;
    if ((blocks || dots) && (art?.track.place !== route.place || art.dots !== dots)) {
      art = new Blocks(grid, paper, teams, route.place, dots);
      surfaces.set(grid, art);
    }
    const screen = view.map ? aerial(grid, state, route, art) : racingView(grid, state, view, art);
    return { grid, view, screen, state, art };
  }
  return { frame, boardAt, moves, duration: demo.ms, filmTime, raceTime, marks: plan.lines.map(filmTime), cuts };
}
