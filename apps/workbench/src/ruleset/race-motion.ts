// How a car moves between two reads of its race, by Nate's "now" order of Dec 17, part 3: "between reads, each car moves toward its
// real count at the pace its last two reads measured, and never past the real count; the timing tower counts the same way. Reduced
// motion stays still." His words of Dec 16, why: the cars had only "a start and finish position - nothing happens during the actual
// racing". Pure: no clock and no page here, so a test drives it frame by frame.

/** One read of one car: how many of its calls were back, and how many of those right, by the server's clock when it wrote them. */
export type Read = { readonly at: number; readonly back: number; readonly right: number };

/**
 * One car as it is drawn: where it is shown, the real count it moves toward, and how fast, in calls a millisecond. `reads` are the ones
 * it is between, oldest first: what its tower row says is counted from them, at the place it is shown.
 */
export type Motion = { readonly shown: number; readonly real: number; readonly pace: number; readonly read: Read; readonly reads: readonly Read[] };

/**
 * A car that lags far behind its real count, after a pause or a page that slept, closes the gap in at most this long, and never past
 * the count. Without it, a car whose last two reads were the same would wait at a count already passed.
 */
export const CATCH_UP_MS = 1000;

/** How long the last stretch takes, from where each car is shown to where its race ended. */
export const FINISH_MS = 800;

/** The reads still ahead of what is shown, and the last one behind it. */
const between = (reads: readonly Read[], shown: number): readonly Read[] => reads.slice(Math.max(0, reads.findLastIndex((r) => r.back <= shown)));

/** A new read of a car. Its pace is what its last two reads measured; with no read before, it is shown where it is. */
export function onRead(was: Motion | undefined, read: Read): Motion {
  if (!was) return { shown: read.back, real: read.back, pace: 0, read, reads: [read] };
  // The same write read twice, or one older than the last: nothing new is measured.
  if (read.at <= was.read.at) return was;
  const shown = Math.min(was.shown, read.back);
  const measured = Math.max(0, (read.back - was.read.back) / (read.at - was.read.at));
  return { shown, real: read.back, pace: Math.max(measured, (read.back - shown) / CATCH_UP_MS), read, reads: [...between(was.reads, shown), read] };
}

/** The race is over, and this is the car's last count, whatever the clocks say. It is driven there from where it is shown: `driven`. */
export const onFinish = (was: Motion, read: Read): Motion => ({ ...was, shown: Math.min(was.shown, read.back), real: read.back, read, reads: [...between(was.reads, was.shown).filter((r) => r.back < read.back), read] });

/**
 * A car part of the way through the last stretch, from 0 to 1. Every car takes the same time over it, in a straight line, so one that is
 * ahead stays ahead unless the other's race truly went further. One that stopped, or was dropped, goes to where it stopped.
 */
export const driven = (from: Motion, part: number): Motion => ({ ...from, shown: part >= 1 ? from.real : from.shown + (from.real - from.shown) * Math.max(0, part) });

/** The car `ms` later: toward its real count, at its measured pace, and never past it. */
export function advance(m: Motion, ms: number): Motion {
  if (m.shown >= m.real || ms <= 0) return m.shown > m.real ? { ...m, shown: m.real } : m;
  return { ...m, shown: Math.min(m.real, m.shown + m.pace * ms) };
}

/** Where a car is, from 0 at the grid to 1 at the finish, as the page draws it and a check reads it. */
export const placeOf = (shown: number, calls: number): number => (calls > 0 ? Math.min(1, Math.max(0, shown / calls)) : 0);

/** The count the timing tower shows: whole calls only, so it never says more came back than did. */
export const countOf = (shown: number): number => Math.floor(shown + 1e-9);

/**
 * How many of the calls the tower counts were right: whole, and from the same two reads that count is between. Between them it is spread
 * evenly, so it never says what that many calls could not make, and at each read it is the read's own.
 */
export function rightOf(m: Motion): number {
  const count = countOf(m.shown);
  const i = m.reads.findLastIndex((r) => r.back <= count);
  const [a, b] = [m.reads[i], m.reads[i + 1]];
  if (!a) return 0;
  return b && b.back > a.back ? a.right + Math.floor(((count - a.back) * (b.right - a.right)) / (b.back - a.back)) : a.right;
}

/**
 * The tower's places, from the same numbers it shows: by right so far, and one out of the race last. On a tie each stays where it was, so
 * two that go side by side never change places at every call.
 */
export const placesBy = (was: readonly string[], car: (id: string) => { readonly right: number; readonly out: boolean }): readonly string[] =>
  [...was].sort((a, b) => Number(car(a).out) - Number(car(b).out) || car(b).right - car(a).right);
