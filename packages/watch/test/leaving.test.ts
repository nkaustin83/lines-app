// The way out, on the framework's real runner, with a terminal of the test's own. The runner draws one last time as it leaves, which a test
// app does not: a race that asked to leave from inside that drawing asked without end, and q ended in an error. Found on Dec 20, 2026.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";

import { watch } from "../src/app.ts";
import { INTRO_MS, OUTRO_MS } from "../src/curtain.ts";
import { watchWall } from "../src/wall/app.ts";
import { madeUpSource } from "../src/wall/made-up.ts";
import { made } from "./races.ts";

// The mock advertises a screen even under a pipe or a dumb shell. tui also
// checks TERM before it writes either alternate-screen sequence.
if (process.env.TERM?.toLowerCase() === "dumb") process.env.TERM = "xterm-256color";

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Opens the race on a terminal of its own, presses each key at its moment, and gives back how it ended and what the terminal was sent. */
async function leaves(keys: readonly (readonly [at: number, key: string])[], still = false, screen: "race" | "wall" = "race") {
  const input = Object.assign(new EventEmitter(), { isTTY: true, setRawMode: () => {}, resume: () => {}, pause: () => {} });
  let sent = "";
  const output = { isTTY: true, columns: 100, rows: 32, write: (bytes: Uint8Array | string) => void (sent += typeof bytes === "string" ? bytes : Buffer.from(bytes).toString("utf8")) };
  const from = performance.now();
  const [env, terminal] = [{ WT_SESSION: "x" }, { input: input as never, output }];
  const ended = screen === "race" ? watch({ run: made("sort"), madeUp: false, kept: "cases/race/made-up-sort.json", date: "Dec 19, 2026", look: "night", still }, env, terminal) : watchWall({ source: madeUpSource(), madeUp: true, look: "night", still, everyMs: 200 }, env, terminal);
  for (const [at, key] of keys) {
    await wait(at - (performance.now() - from));
    input.emit("data", Buffer.from(key));
  }
  const pressed = performance.now();
  let late: ReturnType<typeof setTimeout> | undefined;
  const code = await Promise.race([ended, new Promise((done) => (late = setTimeout(done, OUTRO_MS + 3000, "it never ended")))]);
  clearTimeout(late);
  // Reset the process between runner tests.
  process.exitCode = undefined;
  return { code, took: performance.now() - pressed, sent };
}

for (const screen of ["race", "wall"] as const) test(`q ends the ${screen} with 0 and gives the terminal back, after the flag has driven across`, async () => {
  const { code, took, sent } = await leaves([[300, "x"], [700, "q"]], false, screen);
  assert.equal(code, 0);
  assert.ok(took > OUTRO_MS - 100 && took < OUTRO_MS + 1500, `${took} ms`);
  assert.equal(sent.split("\x1b[?1049h").length - 1, 1, "the screen of its own was taken once");
  assert.equal(sent.split("\x1b[?1049l").length - 1, 1, "and given back once");
});

for (const screen of ["race", "wall"] as const) test(`${screen}: a key in the close, q in the opening, q with less motion, and Ctrl and C each leave at once`, async () => {
  for (const [keys, still] of [[[[300, "x"], [700, "q"], [900, "x"]], false], [[[INTRO_MS / 2, "q"]], false], [[[400, "q"]], true]] as const) {
    const { code, took, sent } = await leaves(keys, still, screen);
    assert.equal(code, 0);
    assert.ok(took < 500, `${took} ms`);
    assert.equal(sent.split("\x1b[?1049l").length - 1, 1);
  }
  // In the opening, in the race, and in the close.
  for (const keys of [[[400, "\x03"]], [[300, "x"], [900, "\x03"]], [[300, "x"], [700, "q"], [900, "\x03"]]] as const) {
    const { code, took, sent } = await leaves(keys, false, screen);
    assert.equal(code, 0, "Lines handles Ctrl+C as a clean exit before the SDK interrupt fallback");
    assert.equal(sent.split("\x1b[?1049l").length-1,1);
    assert.ok(took < 500, `${took} ms`);
    assert.equal(sent.split("\x1b[?1049l").length - 1, 1);
  }
});
