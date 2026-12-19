// What a Flag's and a Rate's race says beyond a Sort's, from its rows: each side of a Flag by itself, and how far off a
// Rate's wrong answers were. Nate's order of Dec 18, Phase H, items 6 to 8. Pure, and nothing of Node: a page may read it.
// It counts and it names no case, but for missedYeses, which is for the owner alone.
import { MIN_CASES, rightRateLowerBound } from "@eve-lines/shapes";

import { above, GRID, linesFor, type Lines, type Point, type Reading, type Targets } from "./propose.ts";

export type Answer = "yes" | "no";
export const ANSWERS = ["yes", "no"] as const;

/** One row of a race, as far as these read it. */
export interface Counted {
  readonly case: string;
  readonly truth: string;
  readonly pick: string | null;
  readonly p: number | null;
}

/**
 * How many more cases a line wants, answered the same way and as often right as the ones above its best score so far: the
 * fewest over every score a line may sit at. 0 when one clears already. Null when no score is right often enough, so more
 * cases like these would never do it. It is a guess from what came back, and is said as one.
 */
export function moreCases(points: readonly Point[], target: number, fewest: number, reading: Reading): number | null {
  // With every case right, this many are enough by the lowest reading: the least any line can ever want.
  const clearsAt = (rate: number, n: number) => (reading === "lowest" ? rightRateLowerBound(rate * n, n) : rate) >= target;
  const least = (rate: number): number | null => {
    if (rate < target || (reading === "lowest" && rate <= target)) return null;
    for (let n = fewest; n <= 100_000; n++) if (clearsAt(rate, n)) return n;
    return null;
  };
  let best: number | null = null;
  for (const at of GRID) {
    const { cases, right } = above(points, at);
    const wants = cases === 0 ? null : least(right / cases);
    if (wants !== null) best = Math.min(best ?? Infinity, Math.max(0, wants - cases));
  }
  // Nothing came back on this side: what a side that is always right would want.
  return points.length === 0 ? least(1) : best;
}

export interface SideCounts {
  /** The cases it answered this way. */
  readonly cases: number;
  readonly right: number;
  readonly rightRate: number | null;
  readonly lowestRate: number | null;
  readonly lines: Lines | null;
  /** About how many more cases answered this way a call line, and a file line, want. 0 where it has one. Null where more like these would not do it, or it may have none. */
  readonly callWants: number | null;
  readonly fileWants: number | null;
}

/** One side of a Flag: the cases answered that way alone, and the lines they would draw. A sure no does nothing, so it may have a file line whatever the rule's yes does. */
export function sideOf(rows: readonly Counted[], answer: Answer, { mayFile, askOnly, targets }: { readonly mayFile: boolean; readonly askOnly: readonly string[]; readonly targets: Targets }): SideCounts {
  const mine = rows.filter((r) => r.pick === answer && r.p !== null);
  const points: Point[] = mine.map((r) => ({ p: r.p as number, right: r.truth === answer }));
  const files = (answer === "no" || mayFile) && !askOnly.includes(answer);
  const right = points.filter((x) => x.right).length;
  const lines = linesFor({ olderPts: points, mayFile: files, targets });
  return {
    cases: points.length,
    right,
    rightRate: points.length ? right / points.length : null,
    lowestRate: points.length ? rightRateLowerBound(right, points.length) : null,
    lines,
    callWants: lines !== null ? 0 : moreCases(points, targets.call, MIN_CASES.call, targets.callReading),
    fileWants: !files ? null : lines !== null && lines.file !== null ? 0 : moreCases(points, targets.file, MIN_CASES.file, targets.fileReading),
  };
}

/** Every real yes a sure no would have let past: answered no, at or above the no side's file line, where a person said yes. Case names: for the owner alone, never a page others read. */
export const missedYeses = (rows: readonly Counted[], noFile: number | null): string[] =>
  noFile === null ? [] : rows.filter((r) => r.truth === "yes" && r.pick === "no" && r.p !== null && r.p >= noFile).map((r) => r.case);

/** A Rate's wrong answers, by how far and which way. Low is a level under the right one. */
export interface Misses {
  readonly oneLow: number;
  readonly oneHigh: number;
  readonly moreLow: number;
  readonly moreHigh: number;
}
export function missesOf(rows: readonly Counted[], levels: readonly string[]): Misses {
  const by = rows.flatMap((r) => (r.pick !== null && r.pick !== r.truth ? [levels.indexOf(r.pick) - levels.indexOf(r.truth)] : []));
  const n = (is: (d: number) => boolean) => by.filter(is).length;
  return { oneLow: n((d) => d === -1), oneHigh: n((d) => d === 1), moreLow: n((d) => d < -1), moreHigh: n((d) => d > 1) };
}
