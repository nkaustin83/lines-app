// Where a rule's two lines would sit, from a race's rows. Pure: no files, no model. Nothing here signs.
import { MIN_CASES, rightRateLowerBound } from "@eve-lines/shapes";

/** A pick a model made: its own probability, and whether it was right. */
export interface Point {
  readonly p: number;
  readonly right: boolean;
  /** False for an option that only asks. It is a case for the call line, and never for the file line. */
  readonly files?: boolean;
}

/**
 * How a line is held to its target. "rate": the share right above it. "lowest": the lowest that share could really be,
 * the lower end of a 95 percent interval, so a lucky few cases never draw a line. A race that has no held-back cases to
 * confirm a line by is read by the lowest. Nate's own lines are read by the rate, and confirmed on held-back cases, by
 * his answer on file-line-reading.
 */
export type Reading = "rate" | "lowest";

export interface Targets {
  /** The right rate the cases above each line must reach. Nate's, for his own lines: 1 in 10 wrong, and 1 in 20. */
  readonly call: number;
  readonly file: number;
  readonly callReading: Reading;
  readonly fileReading: Reading;
}
export const TARGETS: Targets = { call: 0.9, file: 0.95, callReading: "lowest", fileReading: "lowest" };

/** The scores a line may sit at: every hundredth from 0.50 to 1.00. A line below a coin toss is never proposed. */
export const GRID: readonly number[] = Array.from({ length: 51 }, (_, i) => Math.round((0.5 + i / 100) * 100) / 100);

/** One rule's answered rows for one model, asked alone, from one of the engine's own race files. */
export function pointsOf(rows: readonly { model: string; way: string; answers?: Readonly<Record<string, { truth?: string | null; pick: string | null; probability: number | null }>> }[], rule: string, model: string): Point[] {
  return rows
    .filter((r) => r.model === model && r.way === "alone" && r.answers?.[rule]?.truth != null)
    .map((r) => (r.answers as NonNullable<typeof r.answers>)[rule] as { truth: string; pick: string | null; probability: number | null })
    .filter((a) => a.pick !== null && typeof a.probability === "number")
    .map((a) => ({ p: a.probability as number, right: a.pick === a.truth }));
}

/** The cases a model scored at or above `at`, and how many it got right. */
export function above(points: readonly Point[], at: number): { cases: number; right: number } {
  const hit = points.filter((x) => x.p >= at);
  return { cases: hit.length, right: hit.filter((x) => x.right).length };
}

const rate = (a: { cases: number; right: number }) => (a.cases ? a.right / a.cases : 0);

/**
 * Whether a line at `at` clears a target, read one way. `older` must have `fewest` cases above it. `held`, when there are
 * held-back cases, must clear the target too.
 */
export function clears(olderPts: readonly Point[], heldPts: readonly Point[], at: number, target: number, fewest: number, reading: Reading): boolean {
  const o = above(olderPts, at);
  if (o.cases < fewest) return false;
  const ok = (a: { cases: number; right: number }) => (reading === "lowest" ? rightRateLowerBound(a.right, a.cases) : rate(a)) >= target;
  if (!ok(o)) return false;
  if (heldPts.length === 0) return true;
  const h = above(heldPts, at);
  return h.cases > 0 && ok(h);
}

/** The lowest line on the grid that clears, so the most cases fall above it, or null when none does. */
export function lowestClearing(olderPts: readonly Point[], heldPts: readonly Point[], target: number, fewest: number, reading: Reading): number | null {
  return GRID.find((at) => clears(olderPts, heldPts, at, target, fewest, reading)) ?? null;
}

export interface Lines {
  readonly call: number;
  readonly file: number | null;
  readonly aboveCall: { readonly cases: number; readonly right: number };
  readonly aboveFile: { readonly cases: number; readonly right: number } | null;
  readonly heldCall: { readonly cases: number; readonly right: number };
  readonly heldFile: { readonly cases: number; readonly right: number } | null;
}

/**
 * One rule's lines for one model: a call line by the call target, with 30 cases above it; a file line, only where the rule
 * can be undone and reaches nothing outside, by the file target, with 100 cases above it, and never below the call line.
 * Null when no call line clears.
 */
export function linesFor({
  olderPts,
  heldPts = [],
  mayFile,
  targets = TARGETS,
}: {
  readonly olderPts: readonly Point[];
  readonly heldPts?: readonly Point[];
  readonly mayFile: boolean;
  readonly targets?: Targets;
}): Lines | null {
  const call = lowestClearing(olderPts, heldPts, targets.call, MIN_CASES.call, targets.callReading);
  if (call === null) return null;
  const filing = olderPts.filter((x) => x.files !== false);
  const heldFiling = heldPts.filter((x) => x.files !== false);
  let file = mayFile ? lowestClearing(filing, heldFiling, targets.file, MIN_CASES.file, targets.fileReading) : null;
  if (file !== null && file < call) file = GRID.find((at) => at >= call && clears(filing, heldFiling, at, targets.file, MIN_CASES.file, targets.fileReading)) ?? null;
  return { call, file, aboveCall: above(olderPts, call), aboveFile: file === null ? null : above(filing, file), heldCall: above(heldPts, call), heldFile: file === null ? null : above(heldFiling, file) };
}

/** Of the models whose lines were found, the one to propose: a file line over none, then the most cases above it. */
export function pickModel<F extends { readonly lines: Lines }>(found: readonly F[]): F | null {
  const score = (f: F): [number, number, number] => [f.lines.file !== null ? 1 : 0, (f.lines.aboveFile ?? f.lines.aboveCall).cases, f.lines.aboveCall.cases];
  return (
    [...found].sort((a, b) => {
      const x = score(a);
      const y = score(b);
      return y[0] - x[0] || y[1] - x[1] || y[2] - x[2];
    })[0] ?? null
  );
}
