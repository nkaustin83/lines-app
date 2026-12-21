// The race as it is staged on the road. The numbers are never staged: the board is read four times a second, places and counts together, so
// each reading is a real moment of the race. What is staged is where a car is between readings: how close the one behind sits, the look to
// the side, the pass, the slide through a corner. The orchestrator's call of Dec 19, on Nate's words that night: "The motion needs to be
// smoothed, even manipulated to resemble real f1 cars racing, drifting, the illusion of suspense." The road follows the board: where two
// trade places on it, they run side by side, and where one stands ahead, it drives ahead. At each sector line, and at the flag, the two have
// one order.
import { backBy, type Replay } from "./replay.ts";
import { LAP, type Road } from "./road.ts";

/** The order of the models from this moment on, first to last. */
export interface Turn {
  readonly at: number;
  readonly order: readonly number[];
}
export interface Plan {
  readonly replay: Replay;
  /** How they stand on the grid, and on the board while no one has any right: any order is a true one then. */
  readonly grid: readonly number[];
  /** When the first third of the calls were back, the second, and all of them. The car in front is at each line then. */
  readonly lines: readonly [number, number, number];
  /** When the board is read: every READ_MS, and at each line. */
  readonly readings: readonly number[];
  /** The order on the board, from each reading that changed it: by right so far, and on a tie each stays where it was. */
  readonly board: readonly Turn[];
  /** The order on the road, from each time one car passed another. */
  readonly turns: readonly Turn[];
  /** Each car's place on the road, from 0, every SAMPLE_MS. Between two places it is beside the car it is passing. */
  readonly places: readonly Float64Array[];
  /** How many more each place had right than the next, smoothed over the last few seconds, every SAMPLE_MS. */
  readonly leads: readonly Float64Array[];
}
export interface Pose {
  /** Which model, as the race lists them. */
  readonly car: number;
  /** Its place on the road, from 1. */
  readonly place: number;
  /** Along the lap: 0 at the line, below it on the grid, and past 1 once it has taken the flag. */
  readonly lap: number;
  /** Across the road, from its middle, in units. Above 0 is to the right of the way it goes. */
  readonly side: number;
  /** How far its nose is turned into the corner past the way it goes: the slide. */
  readonly slide: number;
  readonly braking: boolean;
}

/** How often the board is read. The orchestrator's call of Dec 20: in a close race the true order turns at nearly every call, up to 15 times a second. */
export const READ_MS = 250;
const SAMPLE_MS = 50;
/** Over how long a car makes a pass, as one part of a bell: it begins before the board turns, and ends after. */
const PASS_MS = 520;
/** A line's own order holds on the road from this long before it to this long after. Where the lead changed just before, it is a close one. */
const LINE_MS = 350;
/** The first calls back turn the board at once. The grid is lined up as the board stands this long after the start, so no one passes on it. */
const SETTLED_MS = 800;

const same = (a: readonly number[], b: readonly number[]) => a.every((x, i) => x === b[i]);
const ease = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
/** The order that stands at a moment. */
const standing = (turns: readonly Turn[], at: number, grid: readonly number[]): readonly number[] => turns.findLast((t) => t.at <= at)?.order ?? grid;

export function planOf(replay: Replay): Plan {
  const all = replay.lanes.flatMap((l) => l.at).sort((a, b) => a - b);
  const third = (n: number) => all[Math.min(all.length - 1, Math.max(0, Math.ceil((all.length * n) / 3) - 1))] ?? 0;
  const lines: [number, number, number] = [third(1), third(2), replay.lasts];
  const listed = replay.lanes.map((_, i) => i);
  const order = (at: number, was: readonly number[]) => {
    const right = replay.lanes.map((lane) => lane.right[backBy(lane, at)]!);
    return [...was].sort((a, b) => right[b]! - right[a]! || was.indexOf(a) - was.indexOf(b));
  };
  const grid = order(Math.min(SETTLED_MS, replay.lasts), listed);

  const readings = [...new Set([...Array.from({ length: Math.ceil(replay.lasts / READ_MS) }, (_, i) => i * READ_MS), ...lines])].sort((a, b) => a - b);
  const board: Turn[] = [];
  for (const at of readings) {
    const was = board.at(-1)?.order ?? grid;
    const next = order(at, was);
    if (!same(next, was)) board.push({ at, order: next });
  }

  // The road: each car's place on the board, as a bell over the time around it, so it knows of a pass before the board does.
  const samples = Math.ceil((replay.lasts + 2_500) / SAMPLE_MS);
  const wanted = Array.from({ length: samples }, (_, i) => {
    const at = i * SAMPLE_MS;
    const line = lines.find((l) => Math.abs(at - l) <= LINE_MS);
    return at < SETTLED_MS ? grid : standing(board, line ?? Math.min(at, replay.lasts), grid);
  });
  const reach = Math.ceil((3 * PASS_MS) / SAMPLE_MS);
  const bell = Array.from({ length: 2 * reach + 1 }, (_, i) => Math.exp(-((((i - reach) * SAMPLE_MS) / PASS_MS) ** 2) / 2));
  const places = listed.map((car) =>
    Float64Array.from({ length: samples }, (_, i) => {
      let [sum, weight] = [0, 0];
      for (let k = 0; k < bell.length; k++) {
        const j = i + k - reach;
        sum += bell[k]! * wanted[Math.min(samples - 1, Math.max(0, j))]!.indexOf(car);
        weight += bell[k]!;
      }
      return sum / weight;
    }),
  );
  const turns: Turn[] = [];
  for (let i = 0; i < samples; i++) {
    const now = [...listed].sort((a, b) => places[a]![i]! - places[b]![i]!);
    if (!same(now, turns.at(-1)?.order ?? grid)) turns.push({ at: i * SAMPLE_MS, order: now });
  }

  const far = 64;
  const smoothed = replay.lanes.map((lane) => {
    const out = new Float64Array(samples);
    let sum = 0;
    for (let i = 0; i < samples; i++) out[i] = (sum += lane.right[backBy(lane, i * SAMPLE_MS)]! - (i >= far ? lane.right[backBy(lane, (i - far) * SAMPLE_MS)]! : 0)) / far;
    return out;
  });
  const ranked = Array.from({ length: samples }, (_, i) => smoothed.map((s) => s[i]!).sort((a, b) => b - a));
  const leads = listed.slice(1).map((_, k) => Float64Array.from({ length: samples }, (_, i) => ranked[i]![k]! - ranked[i]![k + 1]!));
  return { replay, grid, lines, readings, board, turns, places, leads };
}

/** The reading of the board that is on the screen at a moment. At the flag it is the end itself. */
export const readingAt = (plan: Plan, at: number): number => plan.readings.findLast((r) => r <= at) ?? plan.readings[0] ?? 0;
/** The board's order at a moment: the race's own, as it was read last. */
export const orderAt = (plan: Plan, at: number): readonly number[] => standing(plan.board, at, plan.grid);

const between = (curve: Float64Array, at: number): number => {
  const spot = Math.min(curve.length - 1.001, Math.max(0, at / SAMPLE_MS));
  const k = Math.floor(spot);
  return curve[k]! + (curve[k + 1]! - curve[k]!) * (spot - k);
};

/** How much of the lap's time has gone for the car in front, so each third ends as a third of the calls are back. */
function timeOf({ lines }: Plan, at: number): number {
  const marks = [0, ...lines];
  if (at <= 0) return 0;
  for (let k = 0; k < 3; k++) if (at < marks[k + 1]!) return (k + (at - marks[k]!) / (marks[k + 1]! - marks[k]! || 1)) / 3;
  return 1;
}

/** How far the cars run on past the flag, and how soon they stop. They park there in their order, left and right in turn, as on the grid. */
const RUN_ON = 96;
const STOPS_MS = 1_250;
/** Where a car is that runs `behind` milliseconds after the first. Past the flag it runs on, and slows. */
function lapAt(plan: Plan, road: Road, at: number, behind: number): number {
  const end = plan.lines[2];
  const mine = at - behind;
  if (mine <= end) return road.after(timeOf(plan, mine));
  return 1 + (RUN_ON * (1 - Math.exp(-(mine - end) / STOPS_MS))) / LAP;
}

/** The least road from one car's middle to the next one's: a car's own length, and some air. In a tight corner the road between them bends, so more. */
const ROOM = 8;
const ROOM_IN_A_BEND = 26;
/** Where each place on the road is along the lap: each behind the one before it, close when their counts are close, and strung out when they are not. */
function slots(plan: Plan, road: Road, at: number): number[] {
  const size = Math.max(1, ...plan.replay.lanes.map((l) => l.rows.length));
  // The grid is gone by the first corner: there each is its own length behind the next, and no more.
  const off = 1 - Math.exp(-Math.max(0, at) / 900);
  const out: number[] = [];
  let [behind, was, put] = [0, 0, 0];
  for (let place = 0; place < plan.replay.lanes.length; place++) {
    if (place > 0) behind += 155 + Math.min(70, (between(plan.leads[place - 1]!, at) / size) * 2_500) + 26 * Math.sin(at / 610 + place * 2.1) + 14 * Math.sin(at / 233 + place);
    const raw = at <= 0 ? 0 : lapAt(plan, road, at, behind * off);
    put = place === 0 ? raw : put - Math.hypot((was - raw) * LAP, ROOM + ROOM_IN_A_BEND * road.tight(put)) / LAP;
    was = raw;
    out.push(put - (4.2 * (1 - off)) / LAP);
  }
  return out;
}

/** How far to the side of each other two cars go that are level. */
const ABREAST = 3.25;
/** Where every car is at a moment of the race, from the lights, at 0, to a while after the flag. */
export function posesAt(plan: Plan, road: Road, at: number): Pose[] {
  const slot = slots(plan, road, at);
  const place = plan.places.map((curve) => between(curve, at));
  const laps = place.map((p) => {
    const k = Math.min(slot.length - 1, Math.max(0, Math.floor(p)));
    const next = slot[Math.min(slot.length - 1, k + 1)]!;
    return slot[k]! + (next - slot[k]!) * (p - k);
  });
  // The first car is at a line just as that third of the calls is back, even where another is beside it.
  const near = Math.max(...plan.lines.map((line) => Math.exp(-(((at - line) / 450) ** 2))));
  const short = (slot[0]! - Math.max(...laps)) * near;
  laps.forEach((_, i) => (laps[i]! += short));
  const order = laps.map((_, i) => i).sort((a, b) => laps[b]! - laps[a]!);
  const grid = Math.exp(-Math.max(0, at) / 900);
  const start = Math.exp(-Math.max(0, at) / 700);
  /** From 0 at the flag to 1 at rest. */
  const rest = 1 - Math.exp(-Math.max(0, at - plan.lines[2]) / 900);
  // Two that go side by side each keep to the side of the grid they left from, and two from one side to their order in the race. So no two
  // ever change sides while they are level, which in the first second after the lights took one through the other.
  const left = (car: number) => (plan.grid.indexOf(car) % 2) * laps.length + car;
  /** They may go to the side sooner than they leave the grid's own line, since the one behind may be level within a quarter of a second. */
  const out = 1 - Math.exp(-Math.max(0, at) / 240);
  return laps.map((lap, car): Pose => {
    // Two that are nearer than a car's length go side by side, each to its own side, and come back in once one is clear.
    let [aside, level] = [0, 0];
    laps.forEach((other, i) => {
      if (i === car) return;
      const beside = ease((11.6 - Math.abs(other - lap) * LAP) / 4.4);
      aside += (left(car) < left(i) ? -1 : 1) * beside * ABREAST;
      level = Math.max(level, beside);
    });
    const b = order.indexOf(car);
    // A car close behind another looks to one side, and then the other.
    const look = (b > 0 ? 0.75 : 0.3) * Math.sin(at / 420 + car * 1.7);
    const driven = (road.side(lap) + look) * (1 - level) * (1 - grid) + aside * out + (plan.grid.indexOf(car) % 2 === 0 ? -1.75 : 1.75) * start;
    // Three abreast need more of the road than two: in a tight corner their noses turn toward each other.
    const side = Math.max(-4.4, Math.min(4.4, driven * (1 - rest) + (b % 2 === 0 ? -1.8 : 1.8) * rest));
    const braking = rest > 0 ? rest < 0.94 : at > 0 && road.pace(lap + 7 / LAP) < road.pace(lap) - 0.05;
    const slide = at <= 0 ? 0 : road.slide(lap) * (0.8 + 0.2 * Math.sin(at / 110 + car * 2)) * (1 - rest) * (1 - 0.8 * level);
    return { car, place: b + 1, lap, side, slide, braking };
  });
}
