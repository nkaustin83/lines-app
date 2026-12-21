// G2, Nate's redo order of Dec 18: one ask tool for the owner's signed rules over MCP, made from the list the Brief runs.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

import { GENERATED, giveYes, type Ask, type Files, type Given } from "@eve-lines/rules";
import { parseRule, wordsFingerprint } from "@eve-lines/shapes";

import "./agent-imports.ts";

import { withChange } from "../../../packages/rules/src/files.ts";
import { NOT_PROVED } from "../../../packages/rules/src/yes.ts";
import { accepted, AT, files, given, json, labelsOf, lineOf, ruleOf } from "../../../packages/rules/test/made-up.ts";

const { agentAuth, AGENT_AUTHENTICATOR, askDescription, askRule, byAgent, COULD_NOT_ANSWER, NOT_OVER_MCP, NOT_SETTLED, notOn, ONLY_OVER_MCP, whereToSignIn } = await import("../agent/lib/mcp.ts");
const { withFreshAsk } = await import("../agent/lib/ask-rules.ts");
const { aboutACall, GOOD_FOR_MS, priceBook, readPrices } = await import("../agent/lib/prices.ts");
const { allJobs, jobs, signedLineOf } = await import("../agent/lib/lane.ts");
const { decide } = await import("@eve-lines/lane");
const { MOCK_MODEL_ID, mockDecisionModel, spikeLine } = await import("../agent/lib/spike.ts");

const here = (path: string) => new URL(`../${path}`, import.meta.url);
const as = (authenticator: string) => ({ session: { auth: { current: { authenticator, principalId: "u1", principalType: "user", attributes: { role: "member", way: "signed-in", id: "c" } }, initiator: null } }, abortSignal: undefined });
const AGENT = as(AGENT_AUTHENTICATOR);
const SLACK = as("slack");
type Tool = { description: string; approval: { request(ctx: unknown): unknown }; execute(input: unknown, ctx: unknown): Promise<unknown> };
const toolOf = async (name: string) => ((await import(`../agent/tools/${name}.ts`)) as unknown as { default: Tool }).default;

const temps: string[] = [];
after(() => temps.forEach((t) => rmSync(t, { recursive: true, force: true })));

/** Starts the agent on a copy's files, in a process of its own, and says what it loaded and what ask lists. */
type Up = { tools: string[]; channels: string[]; description: string; answer: unknown; slack: [number, string]; mcp: number; keyed: number; signsIn: number; routes: string[]; input: unknown; told: [number, string]; quiet: string };
function start(at: Files, name?: string, settings: Record<string, string> = {}): Up {
  const dir = mkdtempSync(join(tmpdir(), "lines-ask-"));
  temps.push(dir);
  for (const [path, text] of Object.entries(at)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of ["LINES_SPIKE", "LINES_DECISION_MODEL", "VERCEL_ENV", "DATABASE_URL", "BETTER_AUTH_URL", "BETTER_AUTH_SECRET", "VERCEL_PROJECT_PRODUCTION_URL"]) delete env[key];
  Object.assign(env, settings);
  const out = execFileSync(process.execPath, ["--no-warnings", fileURLToPath(here("test/load-agent.mjs")), join(dir, GENERATED), ...(name ? [name] : [])], { env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  return JSON.parse(out.trim().split("\n").at(-1)!);
}
/** The rules the description names as signed and on. */
const listed = (description: string) => (/The rules signed and on: ([^.]+)\./.exec(description)?.[1] ?? "").split(", ").filter(Boolean).sort();

test("sign, Off, On, Undo and delete by the web's own code: after each, the agent still starts, and ask lists the rules signed and on", async () => {
  const size = accepted("size");
  const color = accepted("color");
  const words = (rule: object) => wordsFingerprint(parseRule(rule));
  let at: Files = files({ size, color });
  const yes = async (ask: Ask, how: Given) => {
    const r = await giveYes(at, ask, how);
    assert.ok(r.ok, r.ok ? "" : r.why);
    at = withChange(at, r.files);
  };
  const LATER = "2026-12-10T13:00:00-08:00";

  await yes({ kind: "sign", rule: "size", line: await lineOf(size) }, given(AT, { typed: "size", via: "hosted", proved: true }));
  let up = start(at, "color");
  assert.deepEqual(listed(up.description), ["size"], "signed: listed. accepted alone: not");
  assert.ok(up.description.includes(parseRule(size).question), "its question");
  for (const o of parseRule(size).options) assert.ok(up.description.includes(`${o.id}: ${o.sentence}`), o.id);
  assert.deepEqual(up.answer, notOn("color", ["size"]), "a rule with no signed line is not on");
  assert.deepEqual(up.tools, ["apply", "ask", "decide_issue"], "one ask tool, whatever is signed");

  await yes({ kind: "sign", rule: "color", line: await lineOf(color) }, given(AT, { typed: "color", via: "hosted", proved: true }));
  assert.deepEqual(listed(start(at).description), ["color", "size"]);
  await yes({ kind: "off", rule: "size" }, given(LATER, { via: "hosted", proved: true }));
  up = start(at, "size");
  assert.deepEqual(listed(up.description), ["color"], "Off");
  assert.deepEqual(up.answer, notOn("size", ["color"]), "an off rule is answered plainly, for nothing");
  await yes({ kind: "on", rule: "size" }, given(LATER, { via: "hosted", proved: true }));
  assert.deepEqual(listed(start(at).description), ["color", "size"], "On");
  await yes({ kind: "undo", rule: "size", words: await words(size) }, given(LATER, { via: "hosted", proved: true }));
  assert.deepEqual(listed(start(at).description), ["color"], "Undo");
  await yes({ kind: "delete", rule: "size", words: await words(size) }, given(LATER, { via: "hosted", proved: true }));
  assert.deepEqual(listed(start(at).description), ["color"], "delete");
  // The last signed rule goes, and Lines still starts.
  await yes({ kind: "off", rule: "color" }, given(LATER, { via: "hosted", proved: true }));
  up = start(at, "color");
  assert.match(up.description, /No rule is signed and on in this Lines yet\./);
  assert.deepEqual(up.answer, notOn("color", []));
});

test("a yes from the web that Lines did not prove is the owner's counts for no one: nothing is signed, nothing goes off, and ask lists the same rules", async () => {
  const size = accepted("size");
  const color = accepted("color");
  let at: Files = files({ size, color });
  const signed = await giveYes(at, { kind: "sign", rule: "size", line: await lineOf(size) }, given(AT, { typed: "size", via: "hosted", proved: true }));
  assert.ok(signed.ok, "the control: proved, it signs");
  at = withChange(at, signed.files);
  const LATER = "2026-12-10T13:00:00-08:00";
  for (const proved of [undefined, false]) {
    const how = proved === undefined ? { via: "hosted" } : { via: "hosted", proved };
    for (const [what, ask, when] of [
      ["sign", { kind: "sign", rule: "color", line: await lineOf(color) }, given(AT, { typed: "color", ...how })],
      ["off", { kind: "off", rule: "size" }, given(LATER, how)],
      ["undo", { kind: "undo", rule: "size", words: await wordsFingerprint(parseRule(size)) }, given(LATER, how)],
      ["delete", { kind: "delete", rule: "size", words: await wordsFingerprint(parseRule(size)) }, given(LATER, how)],
    ] as const) assert.deepEqual(await giveYes(at, ask as Ask, when as Given), { ok: false, why: NOT_PROVED }, `${what}, proved ${String(proved)}`);
  }
  const up = start(at, "color");
  assert.deepEqual(listed(up.description), ["size"], "as before the presses");
  assert.deepEqual(up.answer, notOn("color", ["size"]));
});

test("sign, Off, On, Undo and delete of a Flag and a Rate by the web's own code, in the Brief and only when asked: each time the agent starts, with the right rules listed", async () => {
  const flagOf = (id: string) => accepted(id, { form: "flag", options: [{ id: "yes", sentence: "It is odd." }, { id: "no", sentence: "It is plain." }] });
  const rateOf = (id: string) => accepted(id, { form: "rate", options: ["3", "2", "1"].map((level) => ({ id: level, sentence: `Oddness ${level}.` })) });
  const rules = { "flag-asked": flagOf("flag-asked"), "flag-brief": flagOf("flag-brief"), "rate-asked": rateOf("rate-asked"), "rate-brief": rateOf("rate-brief") };
  const ids = Object.keys(rules) as (keyof typeof rules)[];
  let at: Files = { ...files(rules), ...Object.fromEntries(ids.filter((id) => id.endsWith("asked")).map((id) => [`rules/${id}/labels.json`, json(labelsOf({ runs: "asked" }))])) };
  const yes = async (ask: Ask, how: Given) => {
    const r = await giveYes(at, ask, how);
    assert.ok(r.ok, r.ok ? "" : r.why);
    at = withChange(at, r.files);
  };
  const hosted = (hour: number, more: object = {}) => given(`2026-12-10T${hour}:00:00-08:00`, { via: "hosted", proved: true, ...more });
  // One side of a Flag is enough to be asked: the other always asks a person.
  for (const id of ids) {
    const line = id.startsWith("flag") ? { lines: [await lineOf(rules[id], { answer: "no" }, { askedAs: "boolean" })] } : { line: await lineOf(rules[id], {}, { askedAs: "score" }) };
    await yes({ kind: "sign", rule: id, ...line } as Ask, hosted(12, { typed: id }));
  }
  const up = start(at, "flag-asked");
  assert.deepEqual(listed(up.description), ids);
  assert.match(at[GENERATED]!, /briefRules: readonly string\[\] = \["flag-brief","rate-brief"\];/);
  for (const id of ["flag-asked", "flag-brief"]) assert.ok(up.description.includes(`${id}, a Flag. Made up: what is ${id}? Answers. yes: It is odd. no: It is plain.`), up.description);
  for (const id of ["rate-asked", "rate-brief"]) assert.ok(up.description.includes(`${id}, a Rate. Made up: what is ${id}? Levels, lowest first. 3: Oddness 3. 2: Oddness 2. 1: Oddness 1.`), up.description);
  assert.deepEqual(up.answer, { rule: "flag-asked", status: "approval required", why: COULD_NOT_ANSWER, costUsd: 0 }, "it is on, and no model is called here");
  assert.deepEqual(up.tools, ["apply", "ask", "decide_issue"]);
  // Each press on one rule of each type and place in turn, and the agent started after it.
  await yes({ kind: "off", rule: "flag-brief" }, hosted(13));
  await yes({ kind: "off", rule: "rate-asked" }, hosted(13));
  assert.deepEqual(listed(start(at).description), ["flag-asked", "rate-brief"], "Off");
  await yes({ kind: "on", rule: "flag-brief" }, hosted(14));
  await yes({ kind: "on", rule: "rate-asked" }, hosted(14));
  const words = async (id: keyof typeof rules) => wordsFingerprint(parseRule(rules[id]));
  await yes({ kind: "undo", rule: "flag-asked", words: await words("flag-asked") }, hosted(15));
  await yes({ kind: "undo", rule: "rate-brief", words: await words("rate-brief") }, hosted(15));
  assert.deepEqual(listed(start(at).description), ["flag-brief", "rate-asked"], "On, and Undo");
  for (const id of ids) await yes({ kind: "delete", rule: id, words: await words(id) }, hosted(16));
  const none = start(at, "rate-asked");
  assert.match(none.description, /No rule is signed and on in this Lines yet\./, "with every one deleted, Lines still starts");
  assert.deepEqual(none.answer, notOn("rate-asked", []));
});

test("with none accepted, every one off, or every one kept for when asked, the Brief says no rule runs in it, which is true of each, and what to do", async () => {
  const { briefRulesSource } = await import("@eve-lines/rules");
  const size = accepted("size");
  const listOf = async (at: Files): Promise<Files> => ({ ...at, [GENERATED]: await briefRulesSource(at) });
  const off = await giveYes(files({ size }), { kind: "off", rule: "size" }, given("2026-12-10T13:00:00-08:00", { via: "hosted", proved: true }));
  assert.ok(off.ok);
  const says = "Brief for a/b. No rule runs in the Brief now. On the Rules page, accept one that runs in the Brief, turn one on, or move one into the Brief, and the Brief reads issues for it.";
  for (const [what, at] of Object.entries({
    "none accepted": await listOf(files({ size: ruleOf("size") })),
    "every one off": withChange(files({ size }), off.files),
    "every one only when asked": await listOf({ ...files({ size }), "rules/size/labels.json": json(labelsOf({ runs: "asked" })) }),
  })) assert.equal(start(at).quiet, says, what);
  assert.equal(start(await listOf(files({ size }))).quiet, "Brief for a/b. No new issues.", "and with one in the Brief, as before");
});

test("a rule signed after a caller read the tool list answers by its name once the new build is live, and the caller asks as it did before", async () => {
  const size = accepted("size");
  const flag = accepted("is-odd", { form: "flag", options: [{ id: "yes", sentence: "It is odd." }, { id: "no", sentence: "It is plain." }] });
  let at: Files = { ...files({ size, "is-odd": flag }), "rules/is-odd/labels.json": json(labelsOf({ runs: "asked" })) };
  const sign = async (ask: Ask, rule: string) => {
    const r = await giveYes(at, ask, given(AT, { typed: rule, via: "hosted", proved: true }));
    assert.ok(r.ok, r.ok ? "" : r.why);
    at = withChange(at, r.files);
  };
  await sign({ kind: "sign", rule: "size", line: await lineOf(size) }, "size");
  const old = start(at, "is-odd");
  assert.deepEqual(old.answer, notOn("is-odd", ["size"]), "the build the caller read knows no such rule");
  await sign({ kind: "sign", rule: "is-odd", lines: [await lineOf(flag, { answer: "yes" }, { askedAs: "boolean" })] }, "is-odd");
  const now = start(at, "is-odd");
  assert.equal((now.answer as { status: string }).status, "approval required", "the same call, by name, now finds it");
  assert.deepEqual(now.input, old.input, "the tool takes what it took, so what the caller holds of it still fits");
// The caller asks as it did of the old build: one call, with no handshake and no session of its own before it.
  assert.equal(now.told[0], 200);
  assert.match(now.told[1], /is-odd/);
  assert.match(now.told[1], /approval required/, "through eve's own channel");
  assert.match(old.told[1], /No rule of that name is signed and on/);
});

test("with the sign-in server's settings missing, wrong or not https, Lines still loads, Slack still answers, and no agent gets in", async () => {
  const size = accepted("size");
  const signed = await giveYes(files({ size }), { kind: "sign", rule: "size", line: await lineOf(size) }, given(AT, { typed: "size" }));
  assert.ok(signed.ok);
  const at = withChange(files({ size }), signed.files);
  const SECRET = { BETTER_AUTH_SECRET: "made-up-secret-of-32-characters-or-more" };
  const good = start(at, undefined, { ...SECRET, BETTER_AUTH_URL: "https://lines.example" });
  assert.equal(good.signsIn, 200, "with an address it will have, an agent is told where to sign in");
  assert.equal(good.keyed, 401, "and the address for a key is there, and shut");
  assert.deepEqual(good.routes.filter((r) => r.includes("mcp-key")), ["DELETE", "GET", "POST"].map((method) => `mcp-key ${method} /eve/v1/mcp-key`), "with no sign-in document of its own");
  for (const [what, settings] of Object.entries<Record<string, string>>({
    "nothing set": {},
    "no address": SECRET,
    "no secret": { BETTER_AUTH_URL: "https://lines.example" },
    "an empty address": { ...SECRET, BETTER_AUTH_URL: "" },
    "not an address": { ...SECRET, BETTER_AUTH_URL: "lines dot example" },
    "not https": { ...SECRET, BETTER_AUTH_URL: "http://lines.example" },
    "some other scheme": { ...SECRET, BETTER_AUTH_URL: "ftp://lines.example" },
    "Vercel's own address, wrong": { ...SECRET, VERCEL_PROJECT_PRODUCTION_URL: "not a host" },
  })) {
    const up = start(at, undefined, settings);
    assert.deepEqual(up.slack, good.slack, `${what}: Slack`);
    assert.equal(up.mcp, 401, `${what}: a stranger's agent`);
    assert.equal(up.keyed, 401, `${what}: one with a made-up key`);
    assert.deepEqual(up.channels, good.channels, what);
    assert.deepEqual(up.routes, good.routes, `${what}: eve fixes its routes at the build, which may not know the address yet`);
    assert.equal(up.signsIn, what === "no secret" ? 200 : 404, `${what}: where to sign in`);
    assert.deepEqual(listed(up.description), ["size"], what);
  }
  assert.equal(good.slack[0], 200);
  assert.match(good.slack[1], /made-up-challenge/);
  assert.equal(good.mcp, 401);
});

test("a signed rule that is not in the Brief still answers: ask reads every rule that is on", async () => {
  const size = accepted("size");
  let at: Files = files({ size });
  const signed = await giveYes(at, { kind: "sign", rule: "size", line: await lineOf(size) }, given(AT, { typed: "size" }));
  assert.ok(signed.ok);
  at = withChange(at, signed.files);
  const labels = JSON.parse(at["rules/size/labels.json"]!) as object;
  const { briefRulesSource } = await import("@eve-lines/rules");
  at = { ...at, "rules/size/labels.json": json({ ...labels, workflow: "elsewhere" }) };
  at = { ...at, [GENERATED]: await briefRulesSource(at) };
  const up = start(at, "size");
  assert.deepEqual(listed(up.description), ["size"]);
  assert.equal((up.answer as { status: string }).status, "approval required", "it is on, and no model is called here");
  assert.match(at[GENERATED]!, /briefRules: readonly string\[\] = \[\];/, "and the Brief runs none");
});

test("no file is written for a rule, and no script has to run", () => {
  assert.deepEqual(readdirSync(here("agent/tools/")).sort(), ["apply.ts", "ask.ts", "decide_issue.ts"]);
  assert.equal(existsSync(here("scripts/rule-tools.mjs")), false);
});

test("a rule answers a pick, a score and its band, or approval required, and keeps nothing", async () => {
  const type = jobs.find((j) => j.id === "type")!;
  const model = await mockDecisionModel();
  const line = spikeLine(type, MOCK_MODEL_ID);
  assert.deepEqual(await askRule(type, { title: "eve dev crash on start", body: "" }, { model, line }), { rule: "type", status: "answered", pick: "bug", score: 0.93, band: "sure", model: MOCK_MODEL_ID, costUsd: null });
  const likely = await askRule(type, { title: "A dark theme", body: "" }, { model, line });
  assert.equal(likely.status === "answered" && likely.band, "likely");
  assert.deepEqual(await askRule(type, { title: "Something else", body: "" }, { model, line }), { rule: "type", status: "approval required", why: NOT_SETTLED, costUsd: null });
  assert.deepEqual(await askRule(type, { title: "x", body: "" }, { model, line: null }), { rule: "type", status: "approval required", why: COULD_NOT_ANSWER, costUsd: 0 });
  assert.deepEqual(await askRule(type, { title: "x", body: "" }, { model: null, line }), { rule: "type", status: "approval required", why: COULD_NOT_ANSWER, costUsd: 0 });
  const { Experimental_DecisionMockModelV4 } = await import("ai/test");
  const down = new Experimental_DecisionMockModelV4({ provider: "mock", modelId: MOCK_MODEL_ID, supportedQuestionTypes: ["choice"], doDecide: async () => { throw Object.assign(new Error("secret words"), { name: "AI_APICallError", statusCode: 400 }); } });
  await assert.rejects(askRule(type, { title: "x", body: "" }, { model: down, line }), (e: Error) => e.message === "The model call failed (AI_APICallError 400). Nothing was decided.");
});

test("a Flag answers yes or no with how likely yes is, and a Rate a level with its place: at each band, and by each side", async () => {
  const model = await mockDecisionModel();
  const told = { model: MOCK_MODEL_ID, costUsd: null };
  const asked = async (id: string, title: string, change: (line: any) => any = (line) => line) => {
    const job = allJobs.find((j) => j.id === id)!;
    return await askRule(job, { title, body: "" }, { model, line: change(spikeLine(job, MOCK_MODEL_ID)) });
  };
  const left = (rule: string) => ({ rule, status: "approval required", why: NOT_SETTLED, costUsd: null });
  // In the Brief, and only when asked, alike.
  for (const id of ["needs-docs", "shows-secret"]) {
    const job = allJobs.find((j) => j.id === id)!;
    const signed = { undo: job.undo };
    assert.deepEqual(await asked(id, "The docs are wrong"), { rule: id, status: "answered", answer: "yes", likelyYes: 0.95, band: "sure", ...told }, JSON.stringify(signed));
    assert.deepEqual(await asked(id, "A crash"), { rule: id, status: "answered", answer: "no", likelyYes: 0.04, band: "sure", ...told });
    assert.deepEqual(await asked(id, "A theme"), { rule: id, status: "answered", answer: "no", likelyYes: 0.3, band: "likely", ...told });
    assert.deepEqual(await asked(id, "Anything else"), left(id));
    // Signed on one side only: the other is left to a person, and what is said never tells that it was the other side.
    assert.deepEqual(await asked(id, "A crash", (line) => ({ ...line, no: null })), left(id));
    assert.deepEqual(await asked(id, "The docs are wrong", (line) => ({ ...line, yes: null })), left(id));
    assert.equal((await asked(id, "The docs are wrong", (line) => ({ ...line, no: null }))).status, "answered", "and the signed side answers");
  }
  assert.deepEqual(await asked("severity", "A rewrite"), { rule: "severity", status: "answered", level: "1", place: 3, of: 3, score: 0.9, band: "sure", ...told }, "3, 2, 1, lowest first");
  assert.deepEqual(await asked("effort", "A theme"), { rule: "effort", status: "answered", level: "medium", place: 2, of: 3, score: 0.7, band: "likely", ...told });
  assert.deepEqual(await asked("effort", "Anything else"), left("effort"));
});

test("the tool says each rule's type, and what its answer looks like, and only the types there are", async () => {
  const rules = allJobs.map((job) => ({ job, model: signedLineOf(job)!.model }));
  const said = askDescription(rules, new Map());
  assert.deepEqual(listed(said), allJobs.map((j) => j.id).sort(), "every signed rule, in the Brief or not");
  assert.ok(said.indexOf("The rules signed and on") < said.indexOf("A Sort answers"), "the names first");
  for (const words of ["A Sort answers one option and its score.", "A Flag answers yes or no, and likelyYes, how likely yes is.", "A Rate answers one level, its place counted from 1, the lowest, and its score.", "severity, a Rate. How bad is what this GitHub issue reports? Levels, lowest first. 3: ", "type, a Sort. "]) assert.ok(said.includes(words), words);
  assert.doesNotMatch(askDescription(rules.filter((r) => r.job.form === undefined), new Map()), /a Flag|A Flag|a Rate|A Rate/);
  // What it says an answer holds is what one holds.
  const job = allJobs.find((j) => j.id === "needs-docs")!;
  const { reading } = await decide({ job, subject: "a/b#1", state: { title: "A crash", body: "" }, model: await mockDecisionModel(), line: spikeLine(job, MOCK_MODEL_ID), store: { put() {}, logCall() {} } });
  assert.deepEqual([reading.pick, reading.probability, reading.probabilities["yes"]], ["no", 0.96, 0.04]);
});

test("the one log line of a call says no one and nothing of the issue", async (t) => {
  const type = jobs.find((j) => j.id === "type")!;
  const said: string[] = [];
  t.mock.method(console, "log", (line: string) => void said.push(line));
  await askRule(type, { title: "eve dev crash PRIVATE-TITLE", body: "PRIVATE-BODY" }, { model: await mockDecisionModel(), line: spikeLine(type, MOCK_MODEL_ID) });
  assert.deepEqual(said, [`MCP: type, ${MOCK_MODEL_ID}, cost not reported, sure.`]);
});

test("ask answers a person's agent alone; the Brief's own tools refuse one before they run", async () => {
  const ask = await toolOf("ask");
  assert.equal(await ask.approval.request(AGENT), "approved");
  for (const ctx of [SLACK, {}, { session: { auth: { current: null, initiator: null } } }]) {
    assert.deepEqual(await ask.approval.request(ctx), { type: "denied", reason: ONLY_OVER_MCP });
    await assert.rejects(ask.execute({ rule: "type", title: "x", body: "" }, ctx), (e: Error) => e.message === ONLY_OVER_MCP);
  }
  for (const name of ["apply", "decide_issue"]) {
    const tool = await toolOf(name);
    assert.deepEqual(await tool.approval.request({ ...AGENT, toolInput: { ticketId: "x" } }), { type: "denied", reason: NOT_OVER_MCP }, name);
    await assert.rejects(tool.execute({ ticketId: "x", subject: "a/b#1", title: "x", body: "x" }, AGENT), (e: Error) => e.message === NOT_OVER_MCP, name);
  }
  assert.equal(await (await toolOf("decide_issue")).approval.request(SLACK), "approved", "Slack's turns are as before");
  assert.deepEqual([byAgent(AGENT), byAgent(SLACK), byAgent(undefined)], [true, false, false]);
});

test("the channel's caller is who the workbench's check says, and a check that says no one, or throws, lets no one in", async (t) => {
  const request = new Request("https://lines.example/eve/v1/mcp", { method: "POST" });
  const who = { userId: "u1", handle: "someone", role: "member", clientId: "https://client.example/id.json" };
  assert.deepEqual(await agentAuth(async () => who)(request), { authenticator: AGENT_AUTHENTICATOR, principalId: "u1", principalType: "user", attributes: { role: "member", way: "signed-in", id: who.clientId } });
  assert.equal(await agentAuth(async () => null)(request), null);
  const said: string[] = [];
  t.mock.method(console, "error", (line: string) => void said.push(line));
  assert.equal(await agentAuth(async () => { throw new TypeError("token abc123"); })(request), null);
  assert.deepEqual(said, ["An agent's sign-in could not be checked: TypeError"]);
});

test("an address eve will not have never stops Lines as it loads: the check stands alone, and lets no one in", async (t) => {
  const { oauthResource } = await import("eve/channels/auth");
  const { mcpChannel } = await import("eve/channels/mcp");
  const check = agentAuth(async () => null);
  const at = (origin: string) => ({ issuer: `${origin}/eve/v1/lines/auth`, resource: `${origin}/eve/v1/mcp`, scopes: ["lines.ask"] });
  const said: string[] = [];
  t.mock.method(console, "error", (line: string) => void said.push(line));
  for (const [origin, none] of [[null, true], ["http://lines.example", true], ["not an address", true], ["https://lines.example", false], ["http://127.0.0.1:4999", false]] as const) {
    said.length = 0;
    const auth = whereToSignIn(check, origin === null ? null : at(origin), oauthResource as never);
    const { routes } = mcpChannel({ auth, agent: false, tools: true });
    assert.equal(routes.some((r) => r.path === "/.well-known/oauth-protected-resource/eve/v1/mcp"), !none, String(origin));
    assert.equal(auth === check, none, String(origin));
    assert.equal(said.length, origin !== null && none ? 1 : 0, "said once, and not for a copy with no address yet");
  }
  // With one it will have, a stranger's agent is told where to sign in.
  const { routes } = mcpChannel({ auth: whereToSignIn(check, at("https://lines.example"), oauthResource as never), agent: false, tools: true });
  const post = routes.find((r) => r.method === "POST")!.handler as (r: Request, a: unknown) => Promise<Response>;
  const got = await post(new Request("https://lines.example/eve/v1/mcp", { method: "POST", headers: { host: "lines.example", "content-type": "application/json", accept: "application/json, text/event-stream" }, body: "{}" }), { describe: () => assert.fail("no tool is listed"), invokeTool: () => assert.fail("nothing is run") });
  assert.equal(got.status, 401);
  assert.match(got.headers.get("www-authenticate") ?? "", /resource_metadata="https:\/\/lines\.example\/\.well-known\/oauth-protected-resource\/eve\/v1\/mcp"/);
});

test("off production no real model is asked, whoever signs in", async () => {
  const ask = await toolOf("ask");
  // Where this runs may have chosen a model for its tests, as the stranger's walk does. This is of a copy that chose none.
  const chosen = process.env.LINES_DECISION_MODEL;
  delete process.env.LINES_DECISION_MODEL;
  try {
    assert.deepEqual(await ask.execute({ rule: "type", title: "x", body: "" }, AGENT), { rule: "type", status: "approval required", why: COULD_NOT_ANSWER, costUsd: 0 });
  } finally {
    if (chosen !== undefined) process.env.LINES_DECISION_MODEL = chosen;
  }
});

const LIST = { data: [{ id: "made-up/model-1", type: "evaluation", pricing: { input: "0.000000042" } }, { id: "made-up/by-the-call", type: "evaluation", pricing: { request: "0.001" } }, { id: "made-up/free", type: "evaluation", pricing: { input: "0" } }] };
const gateway = (async () => Response.json(LIST)) as unknown as typeof fetch;

test("the price is read in production alone, and a list that is slow, down or odd is no list, never a throw", async () => {
  const production = { VERCEL_ENV: "production" };
  assert.equal((await readPrices(production, gateway)).size, 3);
  let called = 0;
  const counting = (async () => { called += 1; return Response.json(LIST); }) as unknown as typeof fetch;
  for (const at of ["preview", "development", undefined]) assert.equal((await readPrices({ VERCEL_ENV: at }, counting)).size, 0);
  assert.equal(called, 0, "off production, nothing is called");
  const never = ((_: unknown, init?: RequestInit) => new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal!.reason)))) as unknown as typeof fetch;
  const began = Date.now();
  // The limit's own timer does not keep a process alive, so this one does.
  const alive = setInterval(() => {}, 10);
  assert.equal((await readPrices(production, never, 50)).size, 0);
  clearInterval(alive);
  assert.ok(Date.now() - began < 2000);
  for (const bad of [async () => { throw new Error("down"); }, async () => new Response("no", { status: 500 }), async () => new Response("<html>")]) assert.equal((await readPrices(production, bad as unknown as typeof fetch)).size, 0);
});

test("the prices are read only when a list is asked for, once for all who ask, and a failed read is tried again, never made up", async () => {
  type Prices = Awaited<ReturnType<typeof readPrices>>;
  const some: Prices = new Map([["made-up/model-1", { usdPerInputToken: 1, usdPerCall: 0 }]]);
  let time = 0;
  let reads = 0;
  let next: () => Promise<Prices> = async () => some;
  const book = priceBook(() => { reads += 1; return next(); }, () => time);
  let come: (prices: Prices) => void = () => {};
  next = () => new Promise((resolve) => { come = resolve; });
  assert.equal(reads, 0, "nothing is read until a list is asked for");
  const first = book.now();
  const second = book.now();
  come(some);
  assert.deepEqual([await first, await second, reads], [some, some, 1], "one read, however many ask");
  // Good for an hour, then read again behind the caller's back, who gets what is held at once.
  time = GOOD_FOR_MS + 1;
  next = () => new Promise(() => {});
  assert.equal(await book.now(), some);
  assert.equal(reads, 2);
  // A read that fails leaves the price out, and the next caller tries again.
  let tries = 0;
  const unlucky = priceBook(async () => { tries += 1; if (tries === 1) throw new Error("down"); return tries === 2 ? new Map() : some; });
  assert.deepEqual([(await unlucky.now()).size, (await unlucky.now()).size, (await unlucky.now()).size, tries], [0, 0, 1, 3]);
});

test("eve's own MCP channel lists ask with the price that came after Lines started, and changes no other tool", async () => {
  const { mcpChannel } = await import("eve/channels/mcp");
  const type = jobs.find((j) => j.id === "type")!;
  let now: Awaited<ReturnType<typeof readPrices>> = new Map();
  const channel = mcpChannel({ auth: agentAuth(async (r) => (r.headers.get("authorization") === "Bearer good" ? { userId: "u1", handle: "someone", role: "member", clientId: "c" } : null)), agent: false, tools: true });
  const routes = withFreshAsk(channel.routes, [{ job: type, model: "made-up/model-1" }], { now: async () => now });
  assert.deepEqual(routes.map((r) => `${r.method} ${r.path}`), channel.routes.map((r) => `${r.method} ${r.path}`), "the same doors");
  const post = routes.find((r) => r.method === "POST")!;
  const tool = (name: string) => ({ approval: true, name, description: `${name}, as it loaded`, inputSchema: { type: "object", properties: {} } });
  // As eve hands a route its arguments: its own context is there, under symbols no spread carries.
  const args = () => {
    const given = { describe: async () => ({ name: "Lines", skills: [], tools: [tool("apply"), tool("ask"), tool("decide_issue")] }), invokeTool: async () => assert.fail("nothing is run"), waitUntil: () => {}, requestIp: null, params: {} };
    const hidden = { channelName: "mcp", sessionCreator: () => assert.fail("no session starts"), agentInfoRouteResponse: async () => Response.json({ agent: { name: "Lines" } }) };
    for (const [name, value] of Object.entries(hidden)) Object.defineProperty(given, Symbol.for(`eve.route.${name}`), { value, enumerable: false });
    return given;
  };
  const list = async (token: string) => {
    const request = new Request("http://127.0.0.1:4999/eve/v1/mcp", { method: "POST", headers: { host: "127.0.0.1:4999", authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-11-25" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) });
    const response = await (post.handler as (r: Request, a: unknown) => Promise<Response>)(request, args());
    const text = await response.text();
    return { status: response.status, tools: response.status === 200 ? (JSON.parse(/\{.*\}/s.exec(text)![0]) as { result: { tools: { name: string; description: string }[] } }).result.tools : [] };
  };
  const before = await list("good");
  assert.equal(before.status, 200);
  assert.deepEqual(before.tools.map((t) => t.name), ["apply", "ask", "decide_issue"]);
  const said = (from: typeof before, name: string) => from.tools.find((t) => t.name === name)!.description;
  assert.doesNotMatch(said(before, "ask"), /About \$/, "no price yet: left out, not made up");
  assert.match(said(before, "ask"), /The rules signed and on: type\./);
  now = await readPrices({ VERCEL_ENV: "production" }, gateway);
  const after = await list("good");
  assert.match(said(after, "ask"), /About \$0\.0000\d+ a call for an issue of 2,000 characters, title and body together\. A longer issue costs more\./);
  for (const name of ["apply", "decide_issue"]) assert.equal(said(after, name), `${name}, as it loaded`);
  assert.equal((await list("bad")).status, 401, "no one let in sees no list");
});

test("where eve's shape is not the one known, or anything throws, eve's own arguments go through untouched, and the tool is listed with no price", async () => {
  const { mcpChannel } = await import("eve/channels/mcp");
  const type = jobs.find((j) => j.id === "type")!;
  const rules = [{ job: type, model: "made-up/model-1" }];
  const priced = await readPrices({ VERCEL_ENV: "production" }, gateway);
  const good = { now: async () => priced };
  type Given = Record<string | symbol, unknown> & { describe?: unknown };
  type Handler = (request: Request, args: unknown) => unknown;
  /** What a route's handler was handed through the wrapper, and what describe answered it. */
  const through = async (given: Given, book: { now(): Promise<typeof priced> } = good) => {
    let got: Given | null = null;
    const wrapped = withFreshAsk([{ method: "POST", path: "/x", handler: (_: Request, args: unknown) => { got = args as Given; return new Response("ok"); } }] as never, rules, book);
    const response = await (wrapped[0]!.handler as Handler)(new Request("http://127.0.0.1/x"), given);
    assert.equal(await (response as Response).text(), "ok");
    assert.equal(got, given, "eve's own object, never a copy, so whatever it hides on it is there");
    return typeof given.describe === "function" ? ((await (given.describe as () => Promise<unknown>)()) as unknown) : undefined;
  };
  const agent = { name: "Lines", skills: [], tools: [{ approval: true, name: "ask", description: "as it loaded", inputSchema: {} }] };
  const asked = (told: unknown) => (told as typeof agent).tools[0]!.description;

  // The shape it knows, and one tied to the object itself, as a later eve might hide its context: the price is in.
  const byObject = new WeakMap<object, string>();
  const tied: Given = { describe: async () => agent };
  byObject.set(tied, "context");
  assert.match(asked(await through(tied)) as string, /About \$/);
  assert.equal(byObject.get(tied), "context");
  // The same object handed twice is wrapped once.
  const once = tied.describe;
  await through(tied);
  assert.equal(tied.describe, once);

  // Arguments it cannot change, or that are not what it knows: as eve gave them.
  assert.equal(await through(Object.freeze({ describe: async () => agent })), agent);
  assert.equal(await through({}), undefined);
  assert.equal(await through({ describe: "not a function" }), undefined);
  // What describe answers, in shapes this does not know: the very answer, unchanged.
  for (const odd of [null, "text", { name: "Lines" }, { tools: "ask" }, { tools: [null] }, { tools: { ask: {} } }]) assert.equal(await through({ describe: async () => odd }), odd, JSON.stringify(odd));
  // A price book that throws, at once or later.
  for (const now of [() => { throw new Error("at once"); }, async () => { throw new Error("later"); }]) assert.equal(await through({ describe: async () => agent }, { now }), agent);
  // eve's own error is eve's to answer.
  await assert.rejects(through({ describe: async () => { throw new Error("eve's own"); } }), /eve's own/);

  // As Lines loads: routes that are no list, or hold what is not a route, come back as they are, with no throw.
  for (const odd of [undefined, null, "routes", {}, [null], [{ get method() { throw new Error("odd"); } }]]) assert.equal(withFreshAsk(odd as never, rules, good), odd);
  const noHandler = { method: "POST", path: "/x" };
  assert.equal(withFreshAsk([noHandler] as never, rules, good)[0], noHandler);
  // A read that throws at once is a failed read.
  const broken = priceBook(() => { throw new Error("at once"); });
  assert.equal((await broken.now()).size, 0);

  // And through eve's own channel, with arguments it cannot change: 200, the rules right, as they were at the load, and no price.
  const channel = mcpChannel({ auth: agentAuth(async () => ({ userId: "u1", handle: "someone", role: "member", clientId: "c" })), agent: false, tools: true });
  const post = withFreshAsk(channel.routes, rules, good).find((r) => r.method === "POST")!;
  const atLoad = askDescription(rules, new Map());
  const given = Object.freeze({
    describe: async () => ({ ...agent, tools: [{ ...agent.tools[0]!, description: atLoad, inputSchema: { type: "object", properties: {} } }] }),
    waitUntil: () => {}, requestIp: null, params: {},
    [Symbol.for("eve.route.channelName")]: "mcp", [Symbol.for("eve.route.sessionCreator")]: () => assert.fail("no session starts"), [Symbol.for("eve.route.agentInfoRouteResponse")]: async () => Response.json({ agent: { name: "Lines" } }),
  });
  const response = await (post.handler as (r: Request, a: unknown) => Promise<Response>)(new Request("http://127.0.0.1:4999/eve/v1/mcp", { method: "POST", headers: { host: "127.0.0.1:4999", "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-11-25" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) }), given);
  const text = await response.text();
  assert.equal(response.status, 200, text);
  const { tools } = (JSON.parse(/\{.*\}/s.exec(text)![0]) as { result: { tools: { description: string }[] } }).result;
  assert.equal(tools[0]!.description, atLoad);
  assert.deepEqual([listed(atLoad), /About \$/.test(atLoad)], [["type"], false]);
});

test("each rule says about what a call costs at its own signed model, for what length of issue, in plain digits, or nothing it does not know", async () => {
  const prices = await readPrices({ VERCEL_ENV: "production" }, gateway);
  const type = jobs.find((j) => j.id === "type")!;
  assert.match(aboutACall(type, "made-up/model-1", prices)!, /^About \$0\.0000\d{1,2} a call for an issue of 2,000 characters, title and body together\. A longer issue costs more\.$/);
  assert.match(aboutACall(type, "made-up/by-the-call", prices)!, /^About \$0\.0010 a call, whatever the issue's length\.$/);
  for (const unknown of ["made-up/free", "made-up/not-listed"]) assert.equal(aboutACall(type, unknown, prices), null, unknown);
  const said = askDescription([{ job: type, model: "made-up/model-1" }, { job: jobs[1]!, model: "made-up/not-listed" }], prices);
  assert.equal(said.match(/About \$/g)?.length, 1);
  assert.match(said, /each answer says what it cost\./);
});

test("the names and how to ask come before any client's cut, and this copy's own description fits under Claude Code's", () => {
  // Claude Code cuts a tool's description at 4,096 characters: code.claude.com/docs/en/mcp, read Dec 18.
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of ["LINES_SPIKE", "LINES_DECISION_MODEL", "VERCEL_ENV", "DATABASE_URL"]) delete env[key];
  const out = execFileSync(process.execPath, ["--no-warnings", fileURLToPath(here("test/load-agent.mjs")), fileURLToPath(here("agent/lib/brief-rules.generated.ts"))], { env, encoding: "utf8" });
  const { description } = JSON.parse(out.trim().split("\n").at(-1)!) as { description: string };
  assert.ok(description.indexOf("\n\n") < 1000, "the head is short");
  assert.ok(description.length < 4096 - 3 * 120, `${description.length} characters, with room for each rule's price`);
  assert.doesNotMatch(readFileSync(here("agent/lib/mcp.ts"), "utf8"), /\u2014/);
});
