// A race that was kept, put back in the order its calls came back. A kept race holds how long each call took, and not when it came back:
// so the cases are asked again in the order a race asks them, as many at a time as a race asks, each taking as long as its row says. That
// is a clock on paper. No model is called, and nothing is read or written here.
import { isRight, type RaceRun } from "@eve-lines/race/run";

type Row = RaceRun["rows"][number];

/** How many calls a race has out at once: runRace's own. */
export const WORKERS = 6;
/** About how long a replay is driven for, whatever the race took. */
export const PLAY_MS = 20_000;

/** One model's race: when each of its calls came back, in replay time from the first call of all, and what had happened by then. */
export interface Lane {
  readonly model: string;
  readonly rows: readonly Row[];
  readonly at: readonly number[];
  /** By calls back, from none to all: how many were right, how many failed, and what was spent. */
  readonly right: readonly number[];
  readonly failed: readonly number[];
  readonly spent: readonly number[];
  /** Running: the answers whose cost nobody said. What they cost is not known, and it is not nothing. */
  readonly unpriced: readonly number[];
}

export interface Replay {
  readonly run: RaceRun;
  readonly lanes: readonly Lane[];
  readonly calls: number;
  readonly cases: number;
  /** When the last call came back, in replay time. The first came back at 0. */
  readonly lasts: number;
}

/** The rows in the order they were asked: each case to every model before the next case. */
function asked(run: RaceRun): Row[] {
  const models = run.models.map((m) => run.rows.filter((r) => r.model === m.id));
  const order = new Map<string, number>();
  // A race that stopped part way has asked one model about a case more than another: the longest list holds every case.
  for (const rows of [...models].sort((a, b) => b.length - a.length)) for (const r of rows) if (!order.has(r.case)) order.set(r.case, order.size);
  return models.flatMap((rows, m) => rows.map((r) => ({ r, m }))).sort((a, b) => order.get(a.r.case)! - order.get(b.r.case)! || a.m - b.m).map(({ r }) => r);
}

/** When each row came back, on the race's own clock, with `workers` calls out at a time. */
export function clock(rows: readonly Pick<Row, "ms">[], workers = WORKERS): number[] {
  const free = Array.from({ length: workers }, () => 0);
  return rows.map(({ ms }) => {
    const next = free.indexOf(Math.min(...free));
    return (free[next] = free[next]! + ms);
  });
}

/** The running totals, from none of the rows to all of them. */
function sums(rows: readonly Row[], of: (r: Row) => number): number[] {
  const all = [0];
  for (const r of rows) all.push(all.at(-1)! + of(r));
  return all;
}

export function replayOf(run: RaceRun): Replay {
  const rows = asked(run);
  const ends = clock(rows);
  const first = ends.length ? Math.min(...ends) : 0;
  const last = ends.length ? Math.max(...ends) : 0;
  // A race whose calls took no time, as the mock's do, is spread evenly, in the order it was asked.
  const took = last > 0 ? last : rows.length;
  const start = last > 0 ? first : 1;
  const shownAt = rows.map((_, i) => (((last > 0 ? ends[i]! : i + 1) - start) / took) * PLAY_MS);
  const lanes = run.models.map(({ id }) => {
    const mine = rows.flatMap((row, i) => (row.model === id ? [{ row, at: shownAt[i]! }] : [])).sort((a, b) => a.at - b.at);
    const kept = mine.map((m) => m.row);
    return {
      model: id,
      rows: kept,
      at: mine.map((m) => m.at),
      right: sums(kept, (r) => Number(isRight(r))),
      failed: sums(kept, (r) => Number(r.error !== null)),
      spent: sums(kept, (r) => r.usd ?? 0),
      unpriced: sums(kept, (r) => Number(r.error === null && r.usd === null)),
    };
  });
  return { run, lanes, calls: rows.length, cases: new Set(rows.map((r) => r.case)).size, lasts: Math.max(0, ...shownAt) };
}

/** How many of a lane's calls were back by then. */
export function backBy(lane: Lane, at: number): number {
  let [low, high] = [0, lane.at.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (lane.at[middle]! <= at) low = middle + 1;
    else high = middle;
  }
  return low;
}
