// A setting that is there but blank, or spaces alone, is read as one left out: the orchestrator's order of Dec 19. The workbench's
// settingOf says what blank is, and its own test holds settingsEnv to it. This holds what the Brief reads by itself.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { pathToFileURL } from "node:url";

import { GENERATED, giveYes } from "@eve-lines/rules";

import "./agent-imports.ts";
import { withChange } from "../../../packages/rules/src/files.ts";
import { accepted, AT, files, given, lineOf } from "../../../packages/rules/test/made-up.ts";
delete process.env.LINES_SPIKE;

// A rule of its own, signed by a made-up owner, in place of this repo's rules: a fresh copy has no owner and no signed line, and with
// none no model is ever made or asked, so a test of who pays for one would show nothing.
const size = accepted("size");
const signed = await giveYes(files({ size }), { kind: "sign", rule: "size", line: await lineOf(size) }, given(AT, { typed: "size" }));
assert.ok(signed.ok);
const copy = mkdtempSync(join(tmpdir(), "lines-signed-"));
after(() => rmSync(copy, { recursive: true, force: true }));
for (const [path, text] of Object.entries(withChange(files({ size }), signed.files))) {
  mkdirSync(dirname(join(copy, path)), { recursive: true });
  writeFileSync(join(copy, path), text);
}
registerHooks({ resolve: (specifier, context, next) => next(specifier.endsWith("/brief-rules.generated.ts") ? pathToFileURL(join(copy, GENERATED)).href : specifier, context) });

const { whyNotReal, zone } = await import("../agent/lib/where.ts");
const { openKeep, thePool, useKeep } = await import("../agent/lib/store.ts");
const { askingFor, allJobs } = await import("../agent/lib/lane.ts");
const { answerTry, tryAsking } = await import("../agent/lib/try.ts");
const { AGENT_AUTHENTICATOR } = await import("../agent/lib/mcp.ts");
const BLANKS = ["", " ", "   ", "\t", "\r\n"];
const REAL = { VERCEL_ENV: "production" };

/** Runs with the process's own settings as given, undefined for one left out, and puts them back. */
async function having<T>(settings: Record<string, string | undefined>, run: () => T | Promise<T>): Promise<T> {
  const was = Object.fromEntries(Object.keys(settings).map((name) => [name, process.env[name]]));
  const set = (to: Record<string, string | undefined>) => Object.entries(to).forEach(([name, value]) => (value === undefined ? delete process.env[name] : (process.env[name] = value)));
  set(settings);
  try {
    return await run();
  } finally {
    set(was);
  }
}

test("the rule these tests ask is the made-up one, signed, whatever rules this repo has", async () => {
  assert.deepEqual(allJobs.map((job) => job.id), ["size"]);
  assert.equal((await having({ LINES_DECISION_MODEL: undefined }, () => askingFor(allJobs[0]!, new Set()))).model, "made-up/model-1");
});

test("where it runs, its time zone, and its database: a blank is as if it were not there", async () => {
  for (const blank of BLANKS) {
    const said = JSON.stringify(blank);
    assert.equal(whyNotReal({ ...REAL, LINES_SPIKE: blank, LINES_DECISION_MODEL: blank }), null, said);
    assert.equal(zone({ LINES_ZONE: blank }), "UTC", said);
    assert.doesNotThrow(() => new Intl.DateTimeFormat("en", { timeZone: zone({ LINES_ZONE: blank }) }), said);
    assert.throws(() => thePool({ ...REAL, DATABASE_URL: blank }), /DATABASE_URL is not set/, said);
    await assert.rejects(openKeep({ ...REAL, DATABASE_URL: blank }, () => assert.fail("no database is reached")), /DATABASE_URL is not set/, said);
    // Off production it keeps files, in .lines, and never in the folder it runs in.
    const here = process.cwd();
    const dir = mkdtempSync(join(tmpdir(), "lines-blank-"));
    try {
      process.chdir(dir);
      const { store } = await openKeep({ LINES_STORE_DIR: blank });
      await store.logCall({ at: "2026-12-19T12:00:00.000Z", rule: "type", requestedModel: "made-up/model-1", answeredModel: null, inputTokens: null, outputTokens: null, costUsd: null, ms: 1, zeroDataRetention: true, outcome: "missing" });
      assert.deepEqual(readdirSync(dir), [".lines"], said);
    } finally {
      process.chdir(here);
      rmSync(dir, { recursive: true, force: true });
    }
  }
  assert.equal(zone({ LINES_ZONE: "America/Chicago" }), "America/Chicago", "and a value is as it was set");
});

test("on a preview a blank LINES_DECISION_MODEL still asks no model", async () => {
  const ask = ((await import("../agent/tools/ask.ts")) as unknown as { default: { execute(input: unknown, ctx: unknown): Promise<{ status: string; costUsd: number }> } }).default;
  const ctx = { session: { auth: { current: { authenticator: AGENT_AUTHENTICATOR, principalId: "u1", attributes: { way: "signed-in", id: "c" } } } } };
  const asked: string[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => (asked.push(String(input instanceof Request ? input.url : input)), new Response("{}", { status: 500 }))) as typeof fetch;
  try {
    for (const LINES_DECISION_MODEL of [undefined, ...BLANKS]) {
      const answer = await having({ VERCEL_ENV: "preview", LINES_DECISION_MODEL, AI_GATEWAY_API_KEY: "made-up" }, () => ask.execute({ rule: allJobs[0]!.id, title: "x", body: "" }, ctx));
      assert.deepEqual([answer.status, answer.costUsd], ["approval required", 0], JSON.stringify(LINES_DECISION_MODEL));
    }
  } finally {
    globalThis.fetch = real;
  }
  assert.deepEqual(asked, []);
  // And the model a rule is asked of is its signed line's, as with none set.
  const left = await having({ LINES_DECISION_MODEL: undefined }, () => askingFor(allJobs[0]!, new Set()));
  for (const blank of BLANKS) assert.deepEqual(await having({ LINES_DECISION_MODEL: blank }, () => askingFor(allJobs[0]!, new Set())), left);
});

test("the Try box with a blank key, or a blank salt, is not set up", async () => {
  const request = () => new Request("https://app.example/eve/v1/try", { method: "POST", headers: { origin: "https://app.example", "content-type": "application/json" }, body: JSON.stringify({ title: "x", body: "" }) });
  for (const blank of BLANKS) for (const name of ["LINES_TRY_KEY", "LINES_TRY_SALT"]) {
    const env = { ...REAL, LINES_TRY: "1", LINES_TRY_KEY: "made-up", LINES_TRY_SALT: "made-up", [name]: blank };
    assert.equal((await answerTry(request(), { env })).status, 503, `${name} ${JSON.stringify(blank)}`);
  }
});

test("with no Try key, or a blank one, a visitor spends nothing of the owner's: not the app's own Gateway key, nor the project's sign-in", async () => {
  // Both are there, so a fall back to either would have something to spend. Each call says whose key it went out on. And there is a
  // place to count tries, since with none the page says 503 for that, and this would show nothing.
  useKeep({ store: { put() {}, logCall() {}, list: async () => [], lastFilings: async () => [] }, tries: { count: async () => 1 } } as never);
  const asked: string[] = [];
  const answers: number[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => (asked.push(`${input instanceof Request ? input.url : input} on ${new Headers(init?.headers ?? (input instanceof Request ? input.headers : {})).get("authorization")}`), new Response("{}", { status: 500 }))) as typeof fetch;
  try {
    for (const LINES_TRY_KEY of [undefined, ...BLANKS]) {
      const owners = { ...REAL, AI_GATEWAY_API_KEY: "made-up-owner-key", VERCEL_OIDC_TOKEN: "made-up.owner.token" };
      const env = { ...owners, LINES_TRY: "1", LINES_TRY_SALT: "made-up", LINES_TRY_KEY };
      const request = new Request("https://app.example/eve/v1/try", { method: "POST", headers: { origin: "https://app.example", "content-type": "application/json" }, body: JSON.stringify({ title: "The app crashes", body: "" }) });
      answers.push((await having({ ...env, LINES_DECISION_MODEL: undefined }, () => answerTry(request, { env }))).status);
    }
  } finally {
    globalThis.fetch = real;
  }
  assert.deepEqual({ answers, asked: [...new Set(asked)] }, { answers: Array(1 + BLANKS.length).fill(503), asked: [] });
  // With a key of its own the very same try goes out, on that key alone: so it is the key that stopped it above.
  const own: (string | null)[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => (own.push(new Headers(init?.headers ?? (input instanceof Request ? input.headers : {})).get("authorization")), new Response("{}", { status: 500 }))) as typeof fetch;
  try {
    const env = { ...REAL, LINES_TRY: "1", LINES_TRY_SALT: "made-up", LINES_TRY_KEY: "made-up-try-key" };
    await having({ ...env, AI_GATEWAY_API_KEY: "made-up-owner-key", LINES_DECISION_MODEL: undefined }, () => answerTry(new Request("https://app.example/eve/v1/try", { method: "POST", headers: { origin: "https://app.example", "content-type": "application/json" }, body: JSON.stringify({ title: "The app crashes", body: "" }) }), { env }));
  } finally {
    globalThis.fetch = real;
  }
  assert.deepEqual([...new Set(own)], ["Bearer made-up-try-key"]);
});

test("the Try box's second guard holds by itself: with no key of its own it gives no model, and in a spike only the mock", async () => {
  const rule = allJobs[0]!;
  const owners = { ...REAL, AI_GATEWAY_API_KEY: "made-up-owner-key", VERCEL_OIDC_TOKEN: "made-up.owner.token", LINES_DECISION_MODEL: undefined };
  for (const LINES_TRY_KEY of [undefined, ...BLANKS]) assert.deepEqual(await having(owners, () => tryAsking(rule, { ...owners, LINES_TRY_KEY })), { model: null, line: null }, JSON.stringify(LINES_TRY_KEY));
  const own = await having(owners, () => tryAsking(rule, { ...owners, LINES_TRY_KEY: "made-up-try-key" }));
  assert.ok(own.model !== null && typeof own.model !== "string" && own.line !== null, "with a key of its own, a model on that key's gateway");
  // A spike pays with nothing: its mock is asked in this process, and with no mock there is no model, only a name.
  const spike = (LINES_DECISION_MODEL: string | undefined) => having({ LINES_SPIKE: "1", LINES_DECISION_MODEL, AI_GATEWAY_API_KEY: "made-up-owner-key" }, () => tryAsking(rule, { LINES_SPIKE: "1", LINES_DECISION_MODEL }));
  const mock = (await spike("mock")).model;
  assert.ok(mock !== null && typeof mock !== "string" && mock.modelId === "mock/decision-1");
  for (const none of [undefined, "off", "another"]) assert.equal((await spike(none)).model, null, String(none));
});

test("nothing in the agent reads the process's settings in a way that tells a blank from one left out", () => {
  const agent = new URL("../agent/", import.meta.url);
  for (const file of readdirSync(agent, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts"))) {
    const text = readFileSync(new URL(file.replaceAll("\\", "/"), agent), "utf8");
    // By itself a name may only be held to a word, such as "1" or "mock". Anything else goes through settingOf.
    for (const [read] of text.matchAll(/\bprocess\.env\.[A-Z_]+\b(?! [!=]== "[^"]).{0,12}/g)) assert.fail(`${file}: ${read}`);
  }
});
