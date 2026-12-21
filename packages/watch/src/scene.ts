// What the race's screen says at one moment of its replay: the lights, the counts, the sectors, the flag. Numbers alone, and every one is
// the race's own, as the board was read last. Where the cars are is staging.ts, and how it is all drawn is page.ts. No framework is here.
import { middleCall } from "@eve-lines/race/words";

import { backBy, type Replay } from "./replay.ts";
import { orderAt, type Plan, readingAt } from "./staging.ts";

export const LIGHTS = 5;
/** One more light each 0.4 seconds, then a hold at five. All go out as the first call comes back. The orchestrator's call dec17-start-lights. */
export const LIGHT_MS = 400;
export const HOLD_MS = 800;
export const OUT_MS = LIGHT_MS * LIGHTS + HOLD_MS;
/** How long the flag waves, once. */
export const WAVE_MS = 1_600;
/** How long the cars run on after the flag, slowing. */
export const ROLL_MS = 6_000;
export const SECTORS = 3;

export interface Standing {
  /** Which model, as the race lists them: a car keeps its color by it. */
  readonly car: number;
  readonly model: string;
  /** Its place on the timing tower, from 1. */
  readonly place: number;
  readonly back: number;
  readonly right: number;
  /** The calls that brought an answer, and the ones that failed. Together they are the calls back. */
  readonly answered: number;
  readonly failed: number;
}

export interface Scene {
  /** The race's own clock: 0 as the lights go out and the first call comes back, below it before. */
  readonly at: number;
  /** How many lights are lit. None, once the race is on. */
  readonly lights: number;
  readonly racing: boolean;
  /** In the tower's order. */
  readonly cars: readonly Standing[];
  readonly answered: number;
  readonly failed: number;
  readonly calls: number;
  readonly sectors: readonly boolean[];
  readonly spentUsd: number;
  /** The answers so far whose cost nobody said. */
  readonly unpriced: number;
  /** How long a call of the model in front took, at the middle of those back so far. */
  readonly middle: string | null;
  readonly flag: boolean;
  /** How far the flag has waved, from 0 to 1, or null when it is still. */
  readonly wave: number | null;
  /** Whether a later moment will look any different. */
  readonly moving: boolean;
}

export function sceneAt(replay: Replay, plan: Plan, ms: number, { still = false }: { readonly still?: boolean } = {}): Scene {
  // Once every car has come to rest, each later moment is that one, however late: the app draws no more, and an endless time is no place on a road.
  const at = Math.min(still ? ms : ms - OUT_MS, replay.lasts + ROLL_MS);
  const over = at >= replay.lasts;
  // The whole board is one reading: the places, the counts and the cost of one real moment.
  const read = readingAt(plan, at);
  const cars = orderAt(plan, read).map((car, i): Standing => {
    const lane = replay.lanes[car]!;
    const back = at < 0 ? 0 : backBy(lane, read);
    const failed = lane.failed[back]!;
    return { car, model: lane.model, place: i + 1, back, right: lane.right[back]!, answered: back - failed, failed };
  });
  const sum = (of: (c: Standing) => number) => cars.reduce((n, c) => n + of(c), 0);
  const front = cars[0];
  const waved = at - replay.lasts;
  return {
    at,
    lights: still || at >= 0 ? 0 : Math.min(LIGHTS, Math.max(0, Math.floor(ms / LIGHT_MS))),
    racing: at >= 0 && !over,
    cars,
    answered: sum((c) => c.answered),
    failed: sum((c) => c.failed),
    calls: replay.calls,
    sectors: plan.lines.map((line) => at >= line),
    // At the flag it is the race's own total, as it was kept.
    spentUsd: over ? replay.run.spentUsd : sum((c) => replay.lanes[c.car]!.spent[c.back]!),
    unpriced: sum((c) => replay.lanes[c.car]!.unpriced[c.back]!),
    middle: front ? middleCall(replay.lanes[front.car]!.rows.slice(0, front.back)) : null,
    flag: over,
    wave: over && !still && waved < WAVE_MS ? waved / WAVE_MS : null,
    moving: !over || (!still && waved < ROLL_MS),
  };
}
