// A visitor's try: it decides and never applies, keeps nothing typed, and spends one key alone.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { beforeEach, test } from "node:test";
import { pathToFileURL } from "node:url";

import "./agent-imports.ts";
import { tempFolder } from "./temp.ts";
import { TicketStore, type Sql } from "@eve-lines/lane";

const dir = tempFolder("lines-try-");
Object.assign(process.env, { LINES_SPIKE: "1", LINES_DECISION_MODEL: "mock", LINES_STORE_DIR: dir });
const { answerPreflight, answerTry } = await import("../agent/lib/try.ts");
const { PostgresTries, TRIES_AN_HOUR, TRIES_TABLE, visitorOf } = await import("../agent/lib/tries.ts");
const { underCap, DAY_CAP } = await import("../agent/lib/cap.ts");
const { mockDecisionModel } = await import("../agent/lib/spike.ts");
const { ZDR_REFUSED } = await import("../agent/lib/refused.ts");

const ON = { LINES_TRY: "1", LINES_TRY_SALT: "made-up-salt", LINES_SPIKE: "1", LINES_DECISION_MODEL: "mock" };
const NOW = new Date("2026-12-10T19:20:00Z");
const ISSUE = { title: "Dev server crash on start", body: "It exits before it is ready." };
const calls = () => new TicketStore(dir).calls();
const ask = (body: unknown = ISSUE, headers: Record<string, string> = {}, options: object = {}) =>
  answerTry(
    new Request("https://app.example/eve/v1/try", { method: "POST", headers: { "content-type": "application/json", host: "app.example", "x-vercel-forwarded-for": "203.0.113.7", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }),
    { env: ON, now: NOW, ...options },
  );
beforeEach(() => {
  for (const file of ["tries.json", "calls.jsonl"]) rmSync(join(dir, file), { force: true });
});

test("it asks the Brief's signed rules, never one kept for when asked, and says each one's pick, score, and what the dial does", async () => {
  const response = await ask();
  assert.equal(response.status, 200);
  const { rules } = (await response.json()) as any;
  assert.deepEqual(rules.map((r: any) => r.rule), ["type", "priority", "area", "needs-docs", "effort"]);
  assert.deepEqual(rules[0], { rule: "type", pick: "bug", score: 0.93, does: "file" });
  assert.equal(rules[1].does, "ask");
  assert.deepEqual(rules[3], { rule: "needs-docs", pick: "no", score: 0.96, does: "nothing" }, "a Flag's sure no files nothing");
  const likely = ((await (await ask({ title: "A dark theme", body: "" })).json()) as any).rules[0];
  assert.deepEqual([likely.pick, likely.does], ["enhancement", "suggest"]);
  assert.deepEqual(new TicketStore(dir).list(), [], "no ticket is kept, so there is nothing to apply");
});

// Every file the route leads to, and everything each one takes in.
const AGENT = new URL("../agent/", import.meta.url);
function reach(from: string, seen = new Map<string, string>(), outside = new Map<string, string[]>()) {
  if (seen.has(from)) return { seen, outside };
  const text = readFileSync(new URL(from, AGENT), "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
  seen.set(from, text);
  for (const m of text.matchAll(/(?:import|export)\s+(?:type\s+)?([^;"']*?)\s*from\s+"([^"]+)"|import\(\s*"([^"]+)"\s*\)|import\s+"([^"]+)"/g)) {
    const name = (m[2] ?? m[3] ?? m[4])!;
    // A file's data, such as a rule's JSON, holds no code: not followed, as before.
    if (name.startsWith(".") && name.endsWith(".json")) continue;
    const at = name.startsWith(".") ? new URL(name.endsWith(".ts") ? name : `${name}.ts`, new URL(from, AGENT)).href : null;
    // A package, or code outside this folder, such as the workbench's server: named as it is imported, and not followed.
    if (at === null || !at.startsWith(AGENT.href)) outside.set(name, [...(outside.get(name) ?? []), m[1] ?? "*"]);
    else reach(at.slice(AGENT.href.length), seen, outside);
  }
  return { seen, outside };
}

test("nothing the route leads to can post to Slack, write to GitHub, run a tool, or apply a ticket", () => {
  const { seen, outside } = reach("channels/try-it.ts");
  assert.ok(seen.size >= 8, [...seen.keys()].join(", "));
  for (const never of ["lib/outside.ts", "lib/github.ts", "lib/label.ts", "lib/tap.ts", "lib/post.ts", "lib/morning.ts", "channels/slack.ts", "tools/apply.ts", "tools/decide_issue.ts"]) {
    assert.equal(seen.has(never), false, `it leads to ${never}`);
  }
  for (const [file, text] of seen) assert.doesNotMatch(text, /slackFetch|callGitHub|callSlackApi|invokeTool|labelIssue|addLabel\b|takeLabel|\bapply\b|appMayApply|(?<![.\w])fetch\(/, file);
  // What it takes from outside this folder, whole. Anything new is looked at before it is let in. Of the workbench it takes two
  // files, one that reads one setting and one that tells a silent database from one that answered, and each only while it takes nothing
  // itself and asks nothing of the network: settings.ts would bring the sign-in with it.
  const OF_THE_WORKBENCH = ["no-answer.ts", "setting-of.ts"];
  for (const file of OF_THE_WORKBENCH) {
    const text = readFileSync(new URL(`../../../apps/workbench/server/${file}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
    assert.doesNotMatch(text, /\bimport\b\s*[({*\w"]|\bexport\b[^;]*\bfrom\b|\brequire\(|\bfetch\(/, file);
  }
  assert.deepEqual([...outside.keys()].toSorted(), [...OF_THE_WORKBENCH.map((file) => `../../../../apps/workbench/server/${file}`), "@eve-lines/lane", "@neondatabase/serverless", "ai", "ai/test", "eve/channels", "node:crypto", "node:fs", "node:path", "pg", "zod"]);
  // eve hands a route its own ways to run a tool or start a session. They are not passed on.
  assert.match(seen.get("channels/try-it.ts")!, /routes: \[POST\("\/eve\/v1\/try", \(request\) => answerTry\(request\)\), OPTIONS\("\/eve\/v1\/try", async \(request\) => answerPreflight\(request\)\)\]/);
});

test("the search above can fail: from the Slack channel it finds all of them", () => {
  const { seen } = reach("channels/slack.ts");
  for (const found of ["lib/outside.ts", "lib/github.ts", "lib/label.ts"]) assert.ok(seen.has(found), found);
});

test("off unless LINES_TRY is 1", async () => {
  for (const LINES_TRY of [undefined, "", "0", "true"]) {
    const response = await ask(ISSUE, {}, { env: { ...ON, LINES_TRY } });
    assert.equal(response.status, 404, String(LINES_TRY));
  }
  assert.deepEqual(calls(), [], "no model was asked");
});

test("a title of at most 200, a body of at most 2,000, and nothing else", async () => {
  const good = [{ title: "x".repeat(200), body: "y".repeat(2000) }, { title: "x" }, { title: "\u2028".repeat(200), body: "\u0000".repeat(2000) }];
  for (const body of good) assert.equal((await ask(body, { "x-vercel-forwarded-for": "203.0.113.1" })).status, body.title.trim() === "" ? 400 : 200);
  const before = calls().length;
  const bad: unknown[] = [{ title: "x".repeat(201) }, { title: "x", body: "y".repeat(2001) }, { title: "" }, { title: "   " }, {}, { title: 1 }, [], "not json", "", { title: "x", rule: "type" }, { title: "x", body: "z".repeat(30_000) }];
  for (const body of bad) assert.equal((await ask(body)).status, 400, JSON.stringify(body).slice(0, 40));
  assert.equal((await ask(ISSUE, { "content-type": "text/plain" })).status, 415);
  assert.equal((await ask(ISSUE, { "content-length": "999999" })).status, 400);
  assert.equal(calls().length, before, "no model was asked");
});

test("a page on another site cannot use it, and no answer says one may", async () => {
  for (const origin of ["https://evil.example", "https://www.example.com", "null", "https://app.example.evil.example"]) assert.equal((await ask(ISSUE, { origin })).status, 403, origin);
  assert.equal((await ask(ISSUE, { "sec-fetch-site": "cross-site" })).status, 403);
  assert.deepEqual(calls(), []);
  for (const response of [await ask(ISSUE, { origin: "https://app.example" }), await ask(ISSUE, { origin: "https://evil.example" })]) assert.deepEqual(cors(response), []);
});

/** What an answer says of other sites. */
const cors = (response: Response) => [...response.headers].filter(([name]) => name.startsWith("access-control")).map(([name, value]) => `${name}: ${value}`);
const SITE = "https://www.example.com";
const LISTED = { ...ON, LINES_TRY_SITES: `https://one.example, ${SITE} ,not a site,https://two.example/path` };
const MAY = [`access-control-allow-origin: ${SITE}`, "access-control-expose-headers: Retry-After"];

test("a listed site may read every answer, good or bad, and it is named alone", async () => {
  const options = { env: LISTED };
  const answers = [await ask(ISSUE, { origin: SITE }, options), await ask("not json", { origin: SITE }, options), await ask(ISSUE, { origin: SITE, "content-type": "text/plain" }, options), await ask(ISSUE, { origin: SITE }, { env: { ...LISTED, LINES_TRY_SALT: undefined } })];
  for (let i = 0; i < TRIES_AN_HOUR; i += 1) await ask(ISSUE, { origin: SITE }, options);
  answers.push(await ask(ISSUE, { origin: SITE }, options));
  assert.deepEqual(answers.map((a) => a.status), [200, 400, 415, 503, 429]);
  for (const answer of answers) {
    assert.deepEqual(cors(answer), MAY, String(answer.status));
    assert.equal(answer.headers.get("vary"), "Origin");
  }
});

test("any other site, listed badly or not at all, is refused and told nothing", async () => {
  for (const origin of ["https://evil.example", "http://www.example.com", "https://example.com", "https://www.example.com.evil.example", "https://two.example", "null", "*"]) {
    const response = await ask(ISSUE, { origin }, { env: LISTED });
    assert.deepEqual([response.status, cors(response)], [403, []], origin);
  }
  // A listed word that is no site opens nothing to a page that says it is that word.
  for (const word of ["null", "*", "file://", "example.com"]) assert.equal((await ask(ISSUE, { origin: word }, { env: { ...ON, LINES_TRY_SITES: word } })).status, 403, word);
  for (const LINES_TRY_SITES of ["*", "", ",", "https://*.example.com"]) assert.equal((await ask(ISSUE, { origin: SITE }, { env: { ...ON, LINES_TRY_SITES } })).status, 403, LINES_TRY_SITES);
  assert.deepEqual(calls(), []);
});

test("a browser that asks first is told yes for a listed site, and no for any other", async () => {
  const before = (origin: string, env: object = LISTED) => answerPreflight(new Request("https://app.example/eve/v1/try", { method: "OPTIONS", headers: { origin, "access-control-request-method": "POST", "access-control-request-headers": "content-type" } }), env as any);
  const yes = before(SITE);
  assert.equal(yes.status, 204);
  assert.deepEqual(cors(yes).toSorted(), ["access-control-allow-headers: Content-Type", "access-control-allow-methods: POST", ...MAY, "access-control-max-age: 600"].toSorted());
  for (const origin of ["https://evil.example", "null", "https://app.example"]) assert.deepEqual([before(origin).status, cors(before(origin))], [403, []], origin);
  assert.deepEqual([before(SITE, { ...LISTED, LINES_TRY: undefined }).status, before(SITE, ON).status], [404, 403]);
});

test("twenty tries an hour, then 429, and no model is called", async () => {
  for (let i = 0; i < TRIES_AN_HOUR; i += 1) assert.equal((await ask()).status, 200, `try ${i + 1}`);
  const before = calls().length;
  assert.equal(before, TRIES_AN_HOUR * 5);
  const past = await ask();
  assert.equal(past.status, 429);
  assert.equal(past.headers.get("retry-after"), "2400", "forty minutes to the hour");
  assert.equal(calls().length, before, "no model was asked");
  assert.equal((await ask(ISSUE, { "x-vercel-forwarded-for": "203.0.113.8" })).status, 200, "someone else still may");
  assert.equal((await ask(ISSUE, {}, { now: new Date("2026-12-10T20:00:00Z") })).status, 200, "and the next hour");
});

test("in Postgres, a hundred tries at once are counted as a hundred, with no address kept, and a passed hour is cleared", async () => {
  const lane = createRequire(new URL("../../../packages/lane/package.json", import.meta.url));
  const { PGlite } = await import(pathToFileURL(lane.resolve("@electric-sql/pglite")).href);
  const db = new PGlite();
  await db.query(TRIES_TABLE);
  const tries = new PostgresTries({ query: (text: string, params?: unknown[]) => db.query(text, params) } as Sql);
  const visitor = visitorOf(new Headers({ "x-vercel-forwarded-for": "203.0.113.7" }), "salt", "2026-12-10T19");
  const counts = await Promise.all(Array.from({ length: 100 }, () => tries.count(visitor, "2026-12-10T19")));
  assert.deepEqual(counts.toSorted((a, b) => a - b), Array.from({ length: 100 }, (_, i) => i + 1));
  assert.equal(await tries.count(visitor, "2026-12-10T20"), 1);
  const { rows } = await db.query("SELECT * FROM lines_tries");
  assert.equal(rows.length, 1, "the hour that passed is gone");
  assert.doesNotMatch(JSON.stringify(rows), /203\.0\.113/);
});

test("a visitor is a salted hash, new each hour, and one IPv6 network is one visitor", () => {
  const of = (address: string | null, salt = "salt", hour = "2026-12-10T19") => visitorOf(new Headers(address === null ? {} : { "x-vercel-forwarded-for": address }), salt, hour);
  assert.match(of("203.0.113.7"), /^[a-f0-9]{32}$/);
  assert.notEqual(of("203.0.113.7"), of("203.0.113.8"));
  assert.notEqual(of("203.0.113.7"), of("203.0.113.7", "other"), "the salt counts");
  assert.notEqual(of("203.0.113.7"), of("203.0.113.7", "salt", "2026-12-10T20"), "it cannot be followed to the next hour");
  assert.equal(of("2001:db8:1:2::1"), of("2001:db8:1:2:ffff:ffff:ffff:ffff"));
  assert.notEqual(of("2001:db8:1:2::1"), of("2001:db8:1:3::1"));
  assert.equal(of(null), of(""), "a request with no address is counted with the others that have none");
});

test("nothing a visitor types is kept, logged, or sent back", async (t) => {
  const word = "zyxword";
  const said: string[] = [];
  for (const method of ["log", "info", "warn", "error", "debug"] as const) t.mock.method(console, method, (...args: unknown[]) => said.push(args.map(String).join(" ")));
  const answers = [await ask({ title: `A ${word} crash`, body: word })];
  answers.push(await ask({ title: word, body: word.repeat(400) }));
  answers.push(await ask(ISSUE, {}, { model: { modelId: "mock/decision-1", provider: "x", specificationVersion: "v4", doDecide: async () => Promise.reject(new Error(word)) } as any }));
  const sent = await Promise.all(answers.map((a) => a.text()));
  const kept = readdirSync(dir).map((file) => readFileSync(join(dir, file), "utf8"));
  assert.ok(kept.length >= 2, "the calls and the tries were written");
  for (const text of [...sent, ...kept, ...said]) assert.doesNotMatch(text, new RegExp(word), text.slice(0, 200));
});

test("a try's calls are marked as a visitor's, with counts, cost, and time alone, and never count toward the Brief's cap", async () => {
  await ask();
  assert.equal(calls().length, 5);
  for (const call of calls()) {
    assert.equal((call as any).visitor, true);
    assert.deepEqual(Object.keys(call).filter((k) => !["at", "rule", "requestedModel", "answeredModel", "inputTokens", "outputTokens", "costUsd", "ms", "zeroDataRetention", "outcome", "error", "visitor"].includes(k)), []);
  }
  const now = new Date();
  const many = Array.from({ length: DAY_CAP.calls * 5 }, () => ({ ...calls()[0]!, at: now.toISOString(), costUsd: 1 }));
  assert.equal(underCap(many, 3, now), true, "visitors never use up the Brief's day");
  assert.equal(underCap(many.map(({ visitor: _, ...own }: any) => own), 3, now), false, "the same calls by the Brief would");
});

test("with no key of its own, or no salt, it calls no model: it never spends the Brief's sign-in", async (t) => {
  process.env.AI_GATEWAY_API_KEY = "made-up-other-key";
  t.after(() => delete process.env.AI_GATEWAY_API_KEY);
  const out = t.mock.method(globalThis, "fetch", async () => new Response("{}", { status: 500 }));
  for (const env of [{ LINES_TRY: "1", LINES_TRY_SALT: "s" }, { LINES_TRY: "1", LINES_TRY_SALT: "s", LINES_TRY_KEY: "" }, { LINES_TRY: "1", LINES_TRY_KEY: "made-up-key" }, { ...ON, LINES_DECISION_MODEL: undefined }]) {
    assert.equal((await ask(ISSUE, {}, { env })).status, 503, JSON.stringify(env));
  }
  assert.equal(out.mock.callCount(), 0);
});

test("with its key, it asks the model each signed line names, through the Gateway, on that key alone, with zero retention and no training", async (t) => {
  process.env.AI_GATEWAY_API_KEY = "made-up-other-key";
  delete process.env.LINES_DECISION_MODEL; // Each rule is asked of the model its own signed line names.
  t.after(() => {
    delete process.env.AI_GATEWAY_API_KEY;
    process.env.LINES_DECISION_MODEL = "mock";
  });
  const sent: { url: string; auth: string | null; model: string | null; body: any }[] = [];
  t.mock.method(globalThis, "fetch", async (input: any, init: any) => {
    const request = new Request(input, init);
    sent.push({ url: request.url, auth: request.headers.get("authorization"), model: [...request.headers].find(([k]) => /model-id/.test(k))?.[1] ?? null, body: await request.json() });
    // What the Gateway answers once a key's monthly budget is spent.
    return Response.json({ error: { message: "API key budget exceeded.", type: "quota_for_entity_exceeded" } }, { status: 402 });
  });
  const response = await ask(ISSUE, {}, { env: { LINES_TRY: "1", LINES_TRY_SALT: "s", LINES_TRY_KEY: "made-up-try-key" } });
  assert.ok(sent.length >= 3);
  const models = ["made-up/model-1"]; // What a spike's made-up lines name.
  for (const call of sent) {
    assert.equal(new URL(call.url).host, "ai-gateway.vercel.sh");
    assert.equal(call.auth, "Bearer made-up-try-key");
    assert.ok(models.some((model) => `${call.model} ${JSON.stringify(call.body)}`.includes(model)));
    assert.deepEqual(call.body.providerOptions.gateway, { zeroDataRetention: true, disallowPromptTraining: true });
  }
  // Past the budget, every rule falls to its floor, and the visitor is told the call was refused, in words, by the lane's label: its name and status, never the Gateway's message.
  assert.deepEqual([response.status, await response.json()], [502, { error: "The model call was refused (GatewayInternalServerError 402). Nothing was spent." }]);
});

test("a 403 to its zero retention ask says what to do, the orchestrator's dec17-refused-words, and nothing of the Gateway's", async (t) => {
  delete process.env.LINES_DECISION_MODEL;
  t.after(() => {
    process.env.LINES_DECISION_MODEL = "mock";
  });
  // What a Hobby team with no bought credit is answered.
  t.mock.method(globalThis, "fetch", async () => Response.json({ error: { message: "Zero data retention needs a paid plan.", type: "forbidden" } }, { status: 403 }));
  const response = await ask(ISSUE, {}, { env: { LINES_TRY: "1", LINES_TRY_SALT: "s", LINES_TRY_KEY: "made-up-try-key" } });
  assert.deepEqual([response.status, await response.json()], [502, { error: ZDR_REFUSED }]);
});

test("a store that fails answers no one, and calls no model", async (t) => {
  const logged: string[] = [];
  t.mock.method(console, "error", (...args: unknown[]) => logged.push(args.map(String).join(" ")));
  const { useKeep } = await import("../agent/lib/store.ts");
  const broken = { count: async () => Promise.reject(new Error("a secret")) };
  useKeep({ store: new TicketStore(dir), tries: broken });
  let asked = 0;
  const model = (await mockDecisionModel()) as any;
  const counted = new Proxy(model, { get: (m, k) => (k === "doDecide" ? ((asked += 1), m[k]) : m[k]) });
  const response = await ask(ISSUE, {}, { model: counted });
  assert.equal(response.status, 503);
  for (const text of [await response.text(), ...logged]) assert.doesNotMatch(text, /secret|crash on start|before it is ready/, text);
  assert.equal(logged.length, 1, "the failure is logged, by its name");
  assert.equal(asked, 0);
});
