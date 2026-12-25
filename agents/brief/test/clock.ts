// A clock of the test's own, so that no test waits the seconds it is about.
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import type { TestContext } from "node:test";

/** The clock on the wall, taken before any test puts its own in its place. */
const really = setTimeout;

/** Long enough for all that is ready to be heard, by no clock. */
export const settled = async () => { for (let i = 0; i < 50; i += 1) await new Promise((soon) => setImmediate(soon)); };

/** Waits until this process does next to nothing: what is still under way, such as a question to the database here, is over. */
async function quiet(over: () => boolean): Promise<void> {
  for (;;) {
    const since = performance.eventLoopUtilization();
    await new Promise((soon) => really(soon, 10));
    if (over() || performance.eventLoopUtilization(since).utilization < 0.2) return;
  }
}

/**
 * How many seconds of the clock go by before this is answered. It moves a second at a time, and only while nothing is under way. It begins
 * now, or `later` by so many seconds.
 */
export async function seconds(t: TestContext, asked: () => Promise<unknown>, later = 0): Promise<number> {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() + later * 1000 });
  try {
    let over = false;
    const answer = asked().finally(() => void (over = true));
    // Heard below, by whoever waits for it.
    answer.catch(() => {});
    for (let gone = 0; ; gone += 1) {
      await quiet(() => over);
      if (over) return (await answer, gone);
      assert.ok(gone < 120, "it is not answered in two minutes");
      t.mock.timers.tick(1000);
    }
  } finally {
    t.mock.timers.reset();
  }
}
