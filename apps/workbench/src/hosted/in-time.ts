// The most one read of this Lines' server may take. A server may take the call and never answer, and every place that waits on the answer
// would wait with it, and so would the next read.

/** No answer came in the time there is for one. It says nothing of what the answer would have been. */
export class Late extends Error {}
/**
 * The most one read may take, in milliseconds. A read of the rules is about ten calls to GitHub one after another for thirty files, and one
 * more for each six files past that.
 */
export const READ_MS = 15_000;
/** What is asked, or a failure once `ms` have passed. The clock is kept here, so an answer that began and never ended is late too. */
export async function within<T>(ms: number, of: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const stop = new AbortController();
  let clock: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, no) => {
    clock = setTimeout(() => (no(new Late(`This Lines did not answer within ${ms / 1000} seconds.`)), stop.abort()), ms);
  });
  try {
    return await Promise.race([of(stop.signal), late]);
  } finally {
    clearTimeout(clock);
  }
}
