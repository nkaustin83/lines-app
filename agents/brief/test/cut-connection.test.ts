// A database connection that is cut never ends the process: pg says it on the connection itself, beside refusing the question, and in Node
// an error event that no one listens for is a throw no one can catch. Each cut is made in a process of its own, test/cut-connection.mjs.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

type Told = { first: string | null; next: string; another: number; log: string[] };
function cut(how: "connect" | "tables" | "idle"): Told {
  const env = { ...process.env };
  delete env["NODE_TEST_CONTEXT"];
  const { status, stdout, stderr } = spawnSync(process.execPath, ["--no-warnings", fileURLToPath(new URL("cut-connection.mjs", import.meta.url)), how], { env, encoding: "utf8", windowsHide: true, timeout: 30_000 });
  assert.equal(status, 0, `the process ended: ${stderr}`);
  return JSON.parse(stdout.trim().split("\n").at(-1)!) as Told;
}
const ANSWERED = "the one that is cut";

test("cut in the middle of a question on a connection Better Auth took: the question is refused, and the next has a new connection and an answer", () => {
  assert.deepEqual(cut("connect"), { first: "refused: Connection terminated unexpectedly", next: ANSWERED, another: 1, log: [] });
});

test("cut as Lines makes its tables: it is said once, the process lives, and the next question is answered", () => {
  const { next, log } = cut("tables");
  assert.deepEqual([next, log], [ANSWERED, ["Lines could not make its tables. It tries again in 30 seconds."]]);
});

test("cut while no one asks anything: it is said once, and the next question has a new connection and an answer", () => {
  assert.deepEqual(cut("idle"), { first: null, next: ANSWERED, another: 1, log: ["A database connection was dropped while idle."] });
});
