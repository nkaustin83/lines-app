// How a car moves between two reads of its race, by Nate's "now" order of Dec 17, part 3: "between reads, each car moves toward its
// real count at the pace its last two reads measured, and never past the real count; the timing tower counts the same way. Reduced
// motion stays still." His words of Dec 16, why: the cars had only "a start and finish position - nothing happens during the actual
// racing". Pure: no clock and no page here, so a test drives it frame by frame.

/** One read of one car: how many of its calls were back, by the server's clock when it wrote them. */
export type Read = { readonly at: number; readonly back: number };

/** One car as it is drawn: where it is shown, the real count it moves toward, and how fast, in calls a millisecond. */
export type Motion = { readonly shown: number; readonly real: number; readonly pace: number; readonly read: Read };

/**
 * A car that lags far behind its real count, after a pause or a page that slept, closes the gap in at most this long, and never past
 * the count. Without it, a car whose last two reads were the same would wait at a count already passed.
 */
export const CATCH_UP_MS = 1000;

/** A new read of a car. Its pace is what its last two reads measured; with no read before, it is shown where it is. */
export function onRead(was: Motion | undefined, read: Read): Motion {
  if (!was) return { shown: read.back, real: read.back, pace: 0, read };
  // The same write read twice, or one older than the last: nothing new is measured.
  if (read.at <= was.read.at) return was;
  const shown = Math.min(was.shown, read.back);
  const measured = Math.max(0, (read.back - was.read.back) / (read.at - was.read.at));
  return { shown, real: read.back, pace: Math.max(measured, (read.back - shown) / CATCH_UP_MS), read };
}

/** The car `ms` later: toward its real count, at its measured pace, and never past it. */
export function advance(m: Motion, ms: number): Motion {
  if (m.shown >= m.real || ms <= 0) return m.shown > m.real ? { ...m, shown: m.real } : m;
  return { ...m, shown: Math.min(m.real, m.shown + m.pace * ms) };
}

/** Where a car is, from 0 at the grid to 1 at the finish, as the page draws it and a check reads it. */
export const placeOf = (shown: number, calls: number): number => (calls > 0 ? Math.min(1, Math.max(0, shown / calls)) : 0);

/** The count the timing tower shows: whole calls only, so it never says more came back than did. */
export const countOf = (shown: number): number => Math.floor(shown + 1e-9);
