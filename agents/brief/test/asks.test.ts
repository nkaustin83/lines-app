// Phase J, Nate's order of Dec 19, items 9 to 11: the guard before an ask, the row after it, and the key address's own tool list.
import assert from "node:assert/strict";
import { test } from "node:test";

import { mcpChannel } from "eve/channels/mcp";

import "./agent-imports.ts";

const { agentAuth, AGENT_AUTHENTICATOR, askerOf, askRule, keyAuth, notOn } = await import("../agent/lib/mcp.ts");
const { oneAsk, stopped } = await import("../agent/lib/asks.ts");
const { withFreshAsk } = await import("../agent/lib/ask-rules.ts");
const { allJobs } = await import("../agent/lib/lane.ts");
const { mockDecisionModel, MOCK_MODEL_ID, spikeLine } = await import("../agent/lib/spike.ts");
type Connection = NonNullable<ReturnType<typeof askerOf>>;
type Asks = Parameters<typeof oneAsk>[3];
type Row = Parameters<Asks["keep"]>[1];

const KEYED: Connection = { way: "key", id: "key-1", userId: "u1", name: "A script, laptop" };
const SIGNED_IN: Connection = { way: "signed-in", id: "https://client.example/agent.json", userId: "u1" };
const type = allJobs.find((j) => j.id === "type")!;
const DONE = { rule: "type", status: "approval required", why: "made up", costUsd: 0 } as const;
const WORDS = "the app would crash on a secret word: xyzzy";

/** A record that counts as the workbench's does, and keeps its rows here. */
function record({ at = 0, broken = null as null | "count" | "keep" | "slow" } = {}) {
  const rows: (Row & { who: Connection })[] = [];
  const order: string[] = [];
  let count = at;
  const asks: Asks = {
    may: async () => {
      order.push("count");
      if (broken === "count") throw new TypeError("a query with key-1 in it");
      count += 1;
      return { n: count, may: count <= 60, firstStop: count === 61, again: 12 };
    },
    keep: async (who, row) => {
      order.push("keep");
      if (broken === "keep") throw new TypeError("a query with key-1 in it");
      if (broken === "slow") await new Promise(() => {});
      rows.push({ who, ...row });
    },
  };
  return { asks, rows, order };
}
/** The real ask of a real rule, with the stand-in model, as the tool runs it. */
const really = (model: Parameters<typeof askRule>[2]["model"], title = WORDS) => (ended: (how: never) => void) => askRule(type, { title, body: WORDS }, { model, line: spikeLine(type, MOCK_MODEL_ID) }, undefined, ended as never);
const silent = (t: { mock: { method: typeof import("node:test").mock.method } }) => {
  const said: string[] = [];
  for (const how of ["log", "error"] as const) t.mock.method(console, how, (...line: unknown[]) => void said.push(line.join(" ")));
  return said;
};

test("each ask that ran leaves one row, by either way in, with the model, how it ended and its cost, and no word of what was asked", async (t) => {
  const said = silent(t);
  for (const who of [KEYED, SIGNED_IN]) {
    const { asks, rows } = record();
    const sure = await oneAsk(who, "type", "type", asks, really(await mockDecisionModel()));
    assert.equal(sure.status, "answered");
    const asksAPerson = await oneAsk(who, "type", "type", asks, really(await mockDecisionModel(), "nothing it knows").bind(null) as never);
    assert.equal(asksAPerson.status, "answered", "the body still says crash");
    const off = await oneAsk(who, "type", "type", asks, really(null));
    assert.equal(off.status, "approval required");
    const none = await oneAsk(who, WORDS, null, asks, async (ended) => (ended({ model: null, outcome: "not on", costUsd: 0 }), notOn(WORDS, ["type"])));
    assert.equal(none.status, "not on");
    assert.deepEqual(rows.map(({ who: by, ...row }) => [by === who, row]), [
      [true, { rule: "type", model: MOCK_MODEL_ID, outcome: "sure", costUsd: null }],
      [true, { rule: "type", model: MOCK_MODEL_ID, outcome: "sure", costUsd: null }],
      [true, { rule: "type", model: null, outcome: "approval required", costUsd: 0 }],
      [true, { rule: null, model: null, outcome: "not on", costUsd: 0 }],
    ]);
    assert.ok(!JSON.stringify(rows).includes("xyzzy"), "a name that is no rule is the caller's own words, and is not kept");
  }
  assert.ok(!said.join("\n").includes("xyzzy"));
});

test("a model that refuses, fails, or is cut off leaves a row too, and a cost no one reported is null, never 0", async (t) => {
  silent(t);
  const { Experimental_DecisionMockModelV4: Mock } = await import("ai/test");
  const model = (doDecide: () => Promise<never>) => new Mock({ provider: "mock", modelId: "mock/odd", supportedQuestionTypes: ["choice"], doDecide } as never);
  const { asks, rows } = record();
  const refuses = model(async () => ({ answers: { pick: { type: "refusal" } }, usage: { inputTokens: 1, outputTokens: 0 }, warnings: [], response: { modelId: "mock/odd" } }) as never);
  await assert.rejects(oneAsk(KEYED, "type", "type", asks, really(refuses)), /The model call failed/);
  const fails = model(async () => { throw new Error("down"); });
  await assert.rejects(oneAsk(KEYED, "type", "type", asks, really(fails)), /The model call failed/);
  // What fails before a model is asked cost nothing, and says so.
  await assert.rejects(oneAsk(KEYED, "type", "type", asks, async () => { throw new Error("the store is down"); }), /the store is down/);
  // What breaks once a model may have been asked says that its cost is not known.
  const broken = { ...spikeLine(type, MOCK_MODEL_ID), evidence: null } as never;
  await assert.rejects(oneAsk(KEYED, "type", "type", asks, (ended) => askRule(type, { title: "x", body: "" }, { model: fails, line: broken }, undefined, ended)), TypeError);
  assert.deepEqual(rows.map(({ who: _, ...row }) => row), [
    { rule: "type", model: "mock/odd", outcome: "failed", costUsd: null },
    { rule: "type", model: "mock/odd", outcome: "failed", costUsd: null },
    { rule: "type", model: null, outcome: "failed", costUsd: 0 },
    { rule: "type", model: "mock/odd", outcome: "failed", costUsd: null },
  ]);
});

test("a key's 61st ask in a minute reaches no model, is told when to ask again, and costs nothing; the first one stopped leaves a row, the rest none", async () => {
  const { asks, rows, order } = record({ at: 58 });
  let ran = 0;
  const run = async () => (ran += 1, DONE);
  const answers = [];
  for (let i = 0; i < 5; i++) answers.push(await oneAsk(KEYED, "type", "type", asks, run));
  assert.equal(ran, 2, "the 59th and the 60th, and no more");
  assert.deepEqual(answers.slice(2), Array(3).fill(stopped("type", 12)));
  const { why, ...rest } = stopped("type", 12) as { why: string };
  assert.deepEqual(rest, { rule: "type", status: "too many asks", costUsd: 0 });
  assert.match(why, /60 times.*12 seconds/, "the number, and when to ask again");
  assert.deepEqual(rows.map((r) => r.outcome), ["failed", "failed", "stopped"], "the two that ran said nothing of how they ended");
  assert.deepEqual({ ...rows[2], who: 0 }, { who: 0, rule: "type", model: null, outcome: "stopped", costUsd: 0 });
  assert.equal(order[0], "count", "counted before anything else");
  // A name that is no rule is counted too: a loop on a wrong name is a loop.
  const wrong = record({ at: 60 });
  assert.equal((await oneAsk(KEYED, "nothing", null, wrong.asks, run)).status, "too many asks");
  // A signed-in application has no such limit, and is not counted.
  const signedIn = record({ at: 500 });
  assert.equal(await oneAsk(SIGNED_IN, "type", "type", signedIn.asks, run), DONE);
  assert.deepEqual(signedIn.order, ["keep"]);
});

test("a count that cannot be made asks nothing; a row that cannot be written, or is slow, never holds back the answer, and no log quotes the query", async (t) => {
  const said = silent(t);
  let ran = 0;
  const run = async () => (ran += 1, DONE);
  await assert.rejects(oneAsk(KEYED, "type", "type", record({ broken: "count" }).asks, run), TypeError);
  assert.equal(ran, 0, "no model, so nothing spent");
  assert.equal(await oneAsk(KEYED, "type", "type", record({ broken: "keep" }).asks, run), DONE);
  const began = Date.now();
  assert.equal(await oneAsk(KEYED, "type", "type", record({ broken: "slow" }).asks, run, 30), DONE);
  assert.ok(Date.now() - began < 1500);
  assert.deepEqual(said, ["MCP: an ask was answered and its row could not be kept: TypeError"]);
});

test("the caller carries its way in and its id, and never the key; one with neither is no connected application", async (t) => {
  const key = `lines_${"k".repeat(64)}`;
  const request = new Request("https://lines.example/eve/v1/mcp-key", { method: "POST", headers: { authorization: `Bearer ${key}` } });
  const who = { userId: "u1", handle: "someone", role: "member", keyId: "key-1", name: "A script, laptop" };
  const current = await keyAuth(async () => who)(request);
  assert.deepEqual(current, { authenticator: AGENT_AUTHENTICATOR, principalId: "u1", principalType: "user", attributes: { role: "member", way: "key", id: "key-1", name: "A script, laptop" } });
  assert.ok(!JSON.stringify(current).includes(key));
  assert.deepEqual(askerOf({ session: { auth: { current } } }), KEYED);
  assert.deepEqual(askerOf({ session: { auth: { current: await agentAuth(async () => ({ userId: "u1", handle: "someone", role: "member", clientId: SIGNED_IN.id }))(request) } } }), SIGNED_IN);
  for (const odd of [undefined, {}, { session: { auth: { current: null } } }, { session: { auth: { current: { ...current!, authenticator: "slack" } } } }, { session: { auth: { current: { ...current!, attributes: {} } } } }, { session: { auth: { current: { ...current!, attributes: { way: "other", id: "x" } } } } }]) assert.equal(askerOf(odd), null);
  const said = silent(t);
  assert.equal(await keyAuth(async () => { throw new TypeError(`no ${key}`); })(request), null);
  assert.deepEqual(said, ["A key could not be checked: TypeError"], "a check that throws lets no one in, and its message is not said");
});

/** eve's own channel at the key address, or today's, asked one thing, with the three tools the Brief has. */
async function ask(path: string, alone: boolean, body: object, describe?: () => Promise<unknown>) {
  const ran: string[] = [];
  const auth = keyAuth(async () => ({ userId: "u1", handle: "someone", role: "member", keyId: "key-1", name: "x" }));
  const routes = withFreshAsk(mcpChannel({ auth, route: path, agent: false, tools: true }).routes, [], { now: async () => { throw new Error("no prices"); } }, { alone });
  const tool = (name: string) => ({ approval: true, name, description: name, inputSchema: { type: "object", properties: {} } });
  const given = {
    describe: describe ?? (async () => ({ name: "Lines", skills: [], tools: [tool("apply"), tool("ask"), tool("decide_issue")] })),
    invokeTool: async (name: string) => (ran.push(name), { outcome: "completed", output: { ok: true }, modelOutput: { type: "json", value: { ok: true } } }),
    waitUntil: () => {}, requestIp: null, params: {},
  };
  for (const [name, value] of Object.entries({ channelName: "mcp-key", sessionCreator: () => assert.fail("no session starts"), agentInfoRouteResponse: async () => Response.json({ agent: { name: "Lines" } }) })) Object.defineProperty(given, Symbol.for(`eve.route.${name}`), { value, enumerable: false });
  const request = new Request(`https://lines.example${path}`, { method: "POST", headers: { host: "lines.example", "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-11-25" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, ...body }) });
  const response = await (routes.find((r) => r.method === "POST")!.handler as (r: Request, a: unknown) => Promise<Response>)(request, given);
  return { ran, said: JSON.parse(/\{.*\}/s.exec(await response.text())![0]) as { result?: { tools?: { name: string }[]; isError?: boolean }; error?: { message: string } } };
}
const names = (got: Awaited<ReturnType<typeof ask>>) => got.said.result?.tools?.map((t) => t.name);

test("the key address lists ask alone, even with no prices to be had, and runs no other tool; /eve/v1/mcp keeps its three", async () => {
  assert.deepEqual(names(await ask("/eve/v1/mcp-key", true, { method: "tools/list" })), ["ask"]);
  assert.deepEqual(names(await ask("/eve/v1/mcp", false, { method: "tools/list" })), ["apply", "ask", "decide_issue"]);
  for (const name of ["apply", "decide_issue"]) {
    const { ran, said } = await ask("/eve/v1/mcp-key", true, { method: "tools/call", params: { name, arguments: {} } });
    assert.deepEqual(ran, [], `${name} never runs`);
    assert.match(said.error?.message ?? "", /not found|unknown/i, JSON.stringify(said));
  }
  assert.deepEqual((await ask("/eve/v1/mcp-key", true, { method: "tools/call", params: { name: "ask", arguments: {} } })).ran, ["ask"]);
});
