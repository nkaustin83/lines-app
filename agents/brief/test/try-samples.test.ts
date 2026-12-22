// The recorded answers a page shows in place of a live try. Once the file is here, it must be what the route would say.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import "./agent-imports.ts";
import { tempFolder } from "./temp.ts";
Object.assign(process.env, { LINES_DECISION_MODEL: "mock", LINES_STORE_DIR: tempFolder("lines-samples-") });
// @ts-expect-error A script, with no types of its own.
const { ISSUES, record, run } = await import("../scripts/try-samples.mjs");
const { answerTry } = await import("../agent/lib/try.ts");

const FILE = new URL("../try-samples.json", import.meta.url);
const SCRIPT = fileURLToPath(new URL("../scripts/try-samples.mjs", import.meta.url));
const ON = { LINES_TRY: "1", LINES_TRY_SALT: "made-up", LINES_SPIKE: "1", LINES_DECISION_MODEL: "mock" };
/** One of the samples, in the route's own shape. */
function holds(sample: any) {
  assert.deepEqual(Object.keys(sample).toSorted(), ["answer", "body", "id", "title"]);
  assert.deepEqual(Object.keys(sample.answer), ["rules"]);
  assert.ok(sample.answer.rules.length > 0);
  for (const rule of sample.answer.rules) {
    assert.deepEqual(Object.keys(rule).toSorted(), ["does", "pick", "rule", "score"]);
    assert.ok(typeof rule.rule === "string" && typeof rule.pick === "string" && rule.score >= 0 && rule.score <= 1 && typeof rule.does === "string", JSON.stringify(rule));
  }
}

test("four made-up issues, each the route would take, naming no one", () => {
  assert.equal(ISSUES.length, 4);
  for (const { title, body } of ISSUES) {
    assert.ok(title.length <= 200 && body.length <= 2000);
    assert.doesNotMatch(`${title} ${body}`, /@|https?:|#\d|\bNate\b|vercel|\beve\b/i);
  }
});

test("what it records is the route's own answer, in the route's own shape", async () => {
  const samples = await record((request: Request) => answerTry(request, { env: ON as any }));
  assert.deepEqual(samples.map((s: any) => [s.id, s.title, s.body]), ISSUES.map((i: any) => [i.id, i.title, i.body]));
  for (const sample of samples) holds(sample);
});

test("a try that is refused, or not answered in full, is recorded as nothing", async () => {
  await assert.rejects(record(async () => new Response("", { status: 503 })), /503/);
  await assert.rejects(record(async () => Response.json({ rules: [{ rule: "type", pick: null, score: null, does: "asks" }] })), /not every rule/);
  await assert.rejects(record(async () => Response.json({ rules: [] })), /not every rule/);
});

test("however a run ends, it says what it asked and what that cost, and a call that said no cost is never taken as free", async () => {
  type Call = { requestedModel: string; answeredModel: string | null; costUsd: number | null; outcome: string };
  const PAID: Call = { requestedModel: "made-up/model-1", answeredModel: "made-up/model-1", costUsd: 0.00002, outcome: "answered" };
  const FAILED: Call = { requestedModel: "made-up/model-2", answeredModel: null, costUsd: null, outcome: "error" };
  const RULE = { rule: "type", pick: "bug", score: 0.9, does: "file" };
  /** A run whose `failsAt`th issue is refused, with one paid call and one failed one made for it, and two paid for each before it. */
  async function ends(failsAt: number, calls?: () => Call[]) {
    const log: Call[] = [];
    const wrote: unknown[] = [];
    let n = 0;
    const answer = async () => {
      n += 1;
      log.push(PAID, n === failsAt ? FAILED : PAID);
      return n === failsAt ? new Response("", { status: 502 }) : Response.json({ rules: [RULE] });
    };
    return { ...(await run(answer, calls ?? (() => log), (samples: unknown) => wrote.push(samples))), wrote: wrote.length };
  }
  assert.deepEqual(await ends(0), { ok: true, said: "Asked 8, answered 8, failed 0. Spent 0.0160 cents. Models: made-up/model-1.", wrote: 1 });
  const why = "buttons: the try route answered 502. Nothing was written.\n";
  assert.deepEqual(await ends(3), { ok: false, said: `${why}Asked 6, answered 5, failed 1. Spent at least 0.0100 cents: 1 call said no cost. Models: made-up/model-1, made-up/model-2.`, wrote: 0 });
  assert.deepEqual(await ends(3, () => []), { ok: false, said: `${why}Its log holds no call, so it knows of nothing spent.`, wrote: 0 });
  const unread = "How many calls it made, and what they cost, could not be read. AI Gateway, in your Vercel dashboard, shows what the key spent.";
  assert.deepEqual(await ends(3, () => { throw new Error("made up"); }), { ok: false, said: why + unread, wrote: 0 });
});

test("it says the cost first, and calls nothing without --go, or with no key", () => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/GATEWAY|LINES_|VERCEL/.test(name)));
  for (const [args, why] of [[[], /Add --go|No rule here is signed/], [["--go"], /no Gateway key|No rule here is signed/]] as const) {
    const ran = spawnSync(process.execPath, ["--no-deprecation", SCRIPT, ...args], { env, encoding: "utf8", timeout: 30_000 });
    assert.equal(ran.status, 1);
    assert.match(ran.stdout, /calls, at most about [\d.]+ cents/);
    assert.match(ran.stderr, why);
  }
});

test("the file, once it is recorded, holds the four, and nothing else", { skip: !existsSync(FILE) }, () => {
  const text = readFileSync(FILE, "utf8");
  const file = JSON.parse(text);
  assert.deepEqual(file.samples.map((s: any) => [s.id, s.title, s.body]), ISSUES.map((i: any) => [i.id, i.title, i.body]));
  for (const sample of file.samples) holds(sample);
  assert.ok(!Number.isNaN(Date.parse(file.recordedAt)));
});
