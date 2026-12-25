// Time in a test that passes when the test says so. A wait that is told by the real clock tells how busy this computer is, too: with every
// core taken, three questions of a database in memory do not fit in 60 milliseconds, and nothing is wrong with what was asked.
import { AsyncLocalStorage } from "node:async_hooks";
import type { TestContext } from "node:test";

/** All that can go on without a timer has gone on. */
const settled = async () => {
  for (let i = 0; i < 40; i++) await new Promise((r) => setImmediate(r));
};

/** From here on the clock and the timers are made up. What it gives lets so many milliseconds pass, half a second at a time at the most. */
export const clock = (t: TestContext) => {
  const clears = globalThis.clearTimeout;
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() });
  // The database in memory has a clock of its own from before, which it clears now. A real one is cleared as a real one. One of an earlier
  // made-up time is over: Node would take away whichever timer stands at its old place in this one, and a test would wait for that for ever.
  const [sets, made, ours] = [globalThis.setTimeout, globalThis.clearTimeout, new WeakSet<object>()];
  // What a timer does counts as done by whoever set it, as with a real one: Node's made-up ones forget that.
  globalThis.setTimeout = ((does: (...a: unknown[]) => void, ms?: number, ...a: unknown[]) => {
    const one = sets(AsyncLocalStorage.snapshot().bind(null, does), ms, ...a) as unknown as NodeJS.Timeout;
    ours.add(one);
    return one;
  }) as typeof setTimeout;
  globalThis.clearTimeout = ((c?: NodeJS.Timeout) => (c && ours.has(c) ? made(c) : clears(c))) as typeof clearTimeout;
  return async (ms: number) => {
    await settled();
    for (; ms > 0; ms -= 500) (t.mock.timers.tick(Math.min(ms, 500)), await settled());
  };
};

/** Does the work in made-up time, a millisecond whenever nothing else goes on. So it has the time it asks for, and not one more. */
export async function inMadeUpTime<T>(t: TestContext, work: () => Promise<T>): Promise<T> {
  const pass = clock(t);
  let over = false;
  const done = work().finally(() => (over = true));
  done.catch(() => {});
  while (!over) await pass(1);
  t.mock.timers.reset();
  return done;
}
