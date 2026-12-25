// Where Lines cannot check who is asking, since the database is silent or by a fault of its own, a connected application is told that, by a
// 503, and never that its key or its sign-in is bad: at /eve/v1/mcp-key and at /eve/v1/mcp alike, the orchestrator's order of Dec 24. A 401
// is for where Lines looked, and the answer is no. These are the two channel files as they are, on eve's own routes, with the real Better
// Auth and a real Postgres in memory. Every connection to it goes through a gate these checks can shut. Every name is made up, and nothing
// here leaves this machine.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createServer as createSite } from "node:http";
import { connect, createServer, type AddressInfo, type Socket } from "node:net";
import { after, before, beforeEach, test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";

import { HttpError } from "eve/channels/auth";
import { mcpChannel } from "eve/channels/mcp";

import "./agent-imports.ts";
import { seconds } from "./clock.ts";

import { keyApi } from "../../../apps/workbench/server/agent-key.ts";
import { forgetSettings } from "../../../apps/workbench/server/settings.ts";
// @ts-expect-error A script, with no types of its own.
const { postgresHere, WHO } = await import("../scripts/postgres-here.mjs");

const ORIGIN = "https://lines.example";
const ISSUER = `${ORIGIN}/eve/v1/lines/auth`;
// Before the channels are loaded: /eve/v1/mcp reads its own address as it loads.
for (const name of Object.keys(process.env)) if (/^(LINES_(?!SPIKE)|BETTER_AUTH_|DATABASE_URL|VERCEL)/.test(name)) delete process.env[name];
Object.assign(process.env, { BETTER_AUTH_URL: ORIGIN, BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough", LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: "made-up" });
const byKey = (await import("../agent/channels/mcp-key.ts")).default;
const bySignIn = (await import("../agent/channels/mcp.ts")).default;
const { auth, outside } = await import("../agent/lib/sign-in.ts");
const { agentAuth, keyAuth } = await import("../agent/lib/mcp.ts");
const { StoreError, thePool } = await import("../agent/lib/store.ts");

const KEYED = "/eve/v1/mcp-key";
const SIGNED = "/eve/v1/mcp";
const CLIENT = "https://client.example/agent.json";
const SAID = { ok: false, code: "unread", error: "This Lines could not check who is asking. Nothing was asked. Ask again in a minute." };

type Route = { method: string; path: string; handler: (request: Request, args: unknown) => Promise<Response> };
type Routes = { routes: readonly unknown[] };
/** One call for the tool list at a channel's own route, as eve hands it, by an application that sent this, or nothing. */
async function call(channel: Routes, path: string, bearer?: string) {
  const { handler } = (channel.routes as Route[]).find((r) => r.method === "POST" && r.path === path)!;
  const tool = { approval: true, name: "ask", description: "ask", inputSchema: { type: "object", properties: {} } };
  const args = { describe: async () => ({ name: "Lines", skills: [], tools: [tool] }), invokeTool: async () => assert.fail("nothing is run"), waitUntil: () => {}, requestIp: null, params: {} };
  const hidden = { channelName: "mcp", sessionCreator: () => assert.fail("no session starts"), agentInfoRouteResponse: async () => Response.json({ agent: { name: "Lines" } }) };
  for (const [name, value] of Object.entries(hidden)) Object.defineProperty(args, Symbol.for(`eve.route.${name}`), { value, enumerable: false });
  const headers = { host: "lines.example", "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-11-25", ...(bearer === undefined ? {} : { authorization: `Bearer ${bearer}` }) };
  const response = await handler(new Request(ORIGIN + path, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) }), args);
  return { status: response.status, again: response.headers.get("retry-after"), signIn: response.headers.get("www-authenticate"), kept: response.headers.get("cache-control"), text: await response.text() };
}
/** That one answer is the 503, whole: its words, when to ask again, and no offer of a sign-in. So no one was let in, and no tool was listed. */
function isUnread(got: Awaited<ReturnType<typeof call>>, what: string): void {
  assert.deepEqual({ ...got, text: got.status === 503 ? JSON.parse(got.text) : got.text }, { status: 503, again: "60", signIn: null, kept: "no-store", text: SAID }, what);
}
/** What the log is told while a test runs, whoever says it. */
function logged(t: TestContext): string[] {
  const said: string[] = [];
  for (const at of ["error", "warn", "log"] as const) t.mock.method(console, at, (...words: unknown[]) => void said.push(words.map((w) => (w instanceof Error ? `${w.stack}` : String(w))).join(" ")));
  return said;
}
const checks = (said: readonly string[]) => said.filter((line) => /could not be checked/.test(line));

let here: { url: string; db: { query(sql: string, values?: unknown[]): Promise<unknown>; exec(sql: string): Promise<unknown> }; close(): Promise<void> };
const through = new Set<Socket>();
let shut = false;
let mute = false;
const gate = createServer((socket) => {
  through.add(socket);
  socket.on("close", () => through.delete(socket)).on("error", () => {});
  if (shut) return void socket.destroy();
  const on = connect(Number(new URL(here.url).port), "127.0.0.1");
  on.on("error", () => socket.destroy()).on("close", () => socket.destroy());
  socket.on("close", () => on.destroy());
  socket.on("data", (data) => void (mute || on.write(data)));
  on.pipe(socket);
});
/** From here until it is opened again, no connection stands and none is taken. */
async function silence(): Promise<void> {
  shut = true;
  for (const socket of through) socket.destroy();
  // The pool drops what it held idle as it hears of it, so what is asked next asks for a connection of its own.
  while (thePool().totalCount > 0) await new Promise((soon) => setTimeout(soon, 5));
}

const keys = { good: "", bad: `lines_${"a".repeat(64)}`, ended: "" };
const tokens = { good: "", bad: "", ended: "" };
const realFetch = globalThis.fetch;
before(async () => {
  here = await postgresHere();
  await new Promise<void>((ready) => gate.listen(0, "127.0.0.1", ready));
  // The rules here are the made-up ones a spike runs, taken as the files loaded. The database is opened in production alone.
  delete process.env["LINES_SPIKE"];
  Object.assign(process.env, { VERCEL_ENV: "production", DATABASE_URL: `postgres://${WHO}@127.0.0.1:${(gate.address() as AddressInfo).port}/postgres` });
  // Production reads the Gateway's prices for the tool list. No test asks it.
  globalThis.fetch = async () => Promise.reject(new Error("nothing leaves this machine"));
  await thePool().query("select 1");
  await here.db.query(`insert into "lines_user" ("id", "name", "email", "emailVerified", "login", "githubId", "role") values ('mal', 'Mallory M', '99@users.noreply.github.com', true, 'mallory', '99', 'member'), ('wen', 'Wen', '98@users.noreply.github.com', true, 'wen', '98', null)`);
  const make = async (name: string) => (await keyApi(outside as never)!.createApiKey({ body: { userId: "mal", name } })).key;
  keys.good = await make("A script, laptop");
  keys.ended = await make("One that was ended");
  await here.db.query(`update "lines_api_key" set "enabled" = false where "name" = 'One that was ended'`);
  await here.db.query(`insert into "lines_oauth_client" ("id", "clientId", "redirectUris") values ('c', $1, '[]')`, [CLIENT]);
  for (const id of ["mal", "wen"]) await here.db.query(`insert into "lines_oauth_consent" ("id", "clientId", "userId", "scopes", "createdAt", "updatedAt") values ($1, $2, $1, '["lines.ask"]', now(), now())`, [id, CLIENT]);
  tokens.good = await signed({});
  tokens.ended = await signed({ azp: "https://client.example/one-with-no-allow.json" });
  tokens.bad = `${tokens.good.slice(0, -8)}AAAAAAAA`;
});
after(async () => {
  globalThis.fetch = realFetch;
  await thePool().end();
  gate.close();
  await here.close();
});
beforeEach(() => {
  shut = false;
  mute = false;
  forgetSettings();
});
/** An access token as this Lines' sign-in server signs one, with its own key. */
async function signed(claims: Record<string, unknown>): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload = { iss: ISSUER, aud: ORIGIN + SIGNED, sub: "mal", azp: CLIENT, scope: "lines.ask", iat: now, exp: now + 3600, jti: randomUUID(), ...claims };
  return ((await (auth()!.api as unknown as { signJWT(a: unknown): Promise<{ token: string }> }).signJWT({ body: { payload } })) as { token: string }).token;
}
const DOORS = [
  { way: "a key", what: "A key", channel: byKey, path: KEYED, sent: keys, offer: null, most: 14 },
  { way: "a sign-in", what: "An agent's sign-in", channel: bySignIn, path: SIGNED, sent: tokens, offer: `${ORIGIN}/.well-known/oauth-protected-resource${SIGNED}`, most: 10 },
] as const;
type Door = (typeof DOORS)[number];
/** That one answer is eve's own 401: at the address for one that signs in, it says where, and at the other it offers nothing. */
function isRefusal(got: Awaited<ReturnType<typeof call>>, { offer }: Door, what: string): void {
  assert.deepEqual([got.status, got.again], [401, null], what);
  if (offer === null) assert.equal(got.signIn, "Bearer", what);
  else assert.match(got.signIn ?? "", new RegExp(`resource_metadata="${offer.replaceAll(".", "\\.")}"`), what);
}

for (const door of DOORS) {
  const { way, what, channel, path, sent } = door;

  test(`${way}, while the database answers: a good one is let in, and a bad one, an ended one and none at all are each a plain 401`, async () => {
    assert.equal((await call(channel, path, sent.good)).status, 200);
    for (const [name, bearer] of [["bad", sent.bad], ["ended", sent.ended], ["none", undefined]] as const) isRefusal(await call(channel, path, bearer), door, name);
  });

  test(`${way}, while the database is silent: a good one, a bad one, an ended one and none at all are each told the same, and the log says it once`, async (t) => {
    assert.equal((await call(channel, path, sent.good)).status, 200, "good until then");
    const said = logged(t);
    await silence();
    for (const [name, bearer] of [["good", sent.good], ["bad", sent.bad], ["ended", sent.ended], ["none", undefined]] as const) {
      forgetSettings();
      said.length = 0;
      isUnread(await call(channel, path, bearer), name);
      assert.deepEqual(checks(said), [`${what} could not be checked: Error`], name);
      for (const secret of [sent.good, sent.ended, "127.0.0.1", "made-up", "select", "lines_settings"]) assert.ok(!said.join("\n").includes(secret), `${name}: the log says ${secret}`);
    }
    shut = false;
    assert.equal((await call(channel, path, sent.good)).status, 200, "and once it answers, the good one is let in again");
  });

  test(`${way}, with the settings read a moment ago, so that the silence is met at the question itself`, async (t) => {
    assert.equal((await call(channel, path, sent.good)).status, 200);
    const said = logged(t);
    await silence();
    for (const name of ["good", "ended"] as const) isUnread(await call(channel, path, sent[name]), name);
    assert.deepEqual(checks(said), Array(2).fill(`${what} could not be checked.`));
  });

  test(`${way}, while its connection stands and never answers: the same 503, after 10 seconds where the settings are to be read, and at most ${door.most} where they were a moment ago`, async (t) => {
    // A key waits 4 more: the key plugin says of a silence what it says of a bad key, so the workbench asks once more, with a limit of its own.
    const said = logged(t);
    for (const read of [false, true]) {
      mute = false;
      assert.equal((await call(channel, path, sent.good)).status, 200);
      if (!read) forgetSettings();
      mute = true;
      const waited = await seconds(t, async () => isUnread(await call(channel, path, sent.good), String(read)));
      if (read) assert.ok(waited > 0 && waited <= door.most, `${waited} seconds`);
      else assert.equal(waited, 10);
    }
    assert.equal(checks(said).length, 2);
    mute = false;
    assert.equal((await call(channel, path, sent.good)).status, 200, "and once it answers, a new connection lets the good one in");
  });

  test(`${way}: a fault of ours lets no one in, and is a 503 too, with its name alone in the log`, async (t) => {
    const said = logged(t);
    const made = t.mock.method(outside, "auth", () => { throw new TypeError(`made up, with ${sent.good} in it`); });
    isUnread(await call(channel, path, sent.good), "in making the sign-in");
    made.mock.restore();
    forgetSettings();
    await here.db.exec(`alter table "lines_settings" rename to "lines_settings_away"`);
    t.after(() => here.db.exec(`alter table "lines_settings_away" rename to "lines_settings"`));
    isUnread(await call(channel, path, sent.good), "in reading the settings");
    assert.deepEqual(checks(said), [`${what} could not be checked: TypeError`, `${what} could not be checked: error`]);
  });

  test(`${way}, to a Lines with no database, one that may not reach it, or one with no sign-in: a plain 401, since no one can hold a key to it`, async (t) => {
    const said = logged(t);
    const { DATABASE_URL, VERCEL_ENV } = process.env;
    t.after(() => void Object.assign(process.env, { DATABASE_URL, VERCEL_ENV }));
    delete process.env["DATABASE_URL"];
    isRefusal(await call(channel, path, sent.good), door, "no database");
    Object.assign(process.env, { DATABASE_URL, VERCEL_ENV: "preview" });
    isRefusal(await call(channel, path, sent.good), door, "one it may not reach");
    assert.deepEqual(checks(said), Array(2).fill(`${what} could not be checked: StoreError`));
    Object.assign(process.env, { VERCEL_ENV });
    t.mock.method(outside, "auth", () => null);
    isRefusal(await call(channel, path, sent.good), door, "no sign-in");
  });
}

test("one set back to waiting is a 401, as before", async () => {
  isRefusal(await call(bySignIn, SIGNED, await signed({ sub: "wen" })), DOORS[1], "waits");
});

/** Each check on eve's own route, with one answer or one throw in place of the workbench's. */
const BOTH = { keyAuth, agentAuth };
const by = (auth: ReturnType<typeof keyAuth>) => call(mcpChannel({ auth, route: "/x", agent: false, tools: true }), "/x", "made-up");

test("no word is ever let in as a person, and a check can say no other", async (t) => {
  logged(t);
  for (const [name, check] of Object.entries(BOTH)) {
    for (const word of ["ended", "waits"] as const) assert.deepEqual([(await by(check(async () => word))).status, await check(async () => word)(new Request(ORIGIN))], [401, null], `${name}: ${word}`);
    isUnread(await by(check(async () => "unread")), name);
  }
  // The type check holds these: a word that is none of the three, and no answer at all.
  // @ts-expect-error
  keyAuth(async () => "let me in");
  // @ts-expect-error
  agentAuth(async () => null);
});

test("a check that takes longer than 15 seconds, whatever it waits on: the same 503 then, and who it finds later is not let in", async (t) => {
  const said = logged(t);
  const who = { userId: "mal", handle: "mallory", role: "asker", keyId: "k", clientId: CLIENT, name: "made up" };
  for (const [what, auth] of [["A key", keyAuth], ["An agent's sign-in", agentAuth]] as const) {
    for (const after of [14, 16, Number.POSITIVE_INFINITY]) {
      said.length = 0;
      let got: unknown;
      const check = () => new Promise<typeof who>((found) => { if (Number.isFinite(after)) setTimeout(() => found(who), after * 1000); });
      const waited = await seconds(t, async () => void (got = await auth(check)(new Request(ORIGIN)).catch((error: unknown) => error)));
      if (after === 14) {
        assert.deepEqual([waited, (got as { principalId?: string }).principalId, said], [14, "mal", []], what);
        continue;
      }
      assert.ok(got instanceof HttpError && got.status === 503, `${what}, ${after}`);
      assert.deepEqual([waited, said], [15, [`${what} could not be checked in 15 seconds.`]], what);
    }
  }
});

test("a check that throws lets no one in: the same 503 whatever it threw, and a 401 only where there is no database to reach", async (t) => {
  const said = logged(t);
  // The second is an answer of its own, by eve's own error. It is not passed on.
  const thrown = [[new TypeError("token abc123"), 503, "TypeError"], [new HttpError(402, { message: "made up" }), 503, "HttpError"], ["token abc123", 503, "unknown"], [new StoreError("made up"), 401, "StoreError"]] as const;
  for (const [name, check] of Object.entries(BOTH)) {
    for (const [error, status, line] of thrown) {
      said.length = 0;
      const got = await by(check(async () => { throw error; }));
      if (status === 503) isUnread(got, `${name}: ${line}`);
      else assert.equal(got.status, status, `${name}: ${line}`);
      assert.deepEqual(said, [`${name === "keyAuth" ? "A key" : "An agent's sign-in"} could not be checked: ${line}`]);
    }
  }
});

test("the script a person is given for a key says the 503 in its own words", async (t) => {
  logged(t);
  await silence();
  const { status, text } = await call(byKey, KEYED, keys.good);
  const site = createSite((_, response) => void response.writeHead(status, { "content-type": "application/json" }).end(text));
  await new Promise<void>((ready) => site.listen(0, "127.0.0.1", ready));
  t.after(() => site.close());
  const script = fileURLToPath(new URL("../scripts/ask-with-a-key.mjs", import.meta.url));
  const env = { ...process.env, LINES_ADDRESS: `http://127.0.0.1:${(site.address() as AddressInfo).port}`, LINES_KEY: keys.good };
  const { code, says } = await new Promise<{ code: unknown; says: string }>((done) => execFile(process.execPath, [script, "type", "A title"], { env, windowsHide: true }, (error, _, says) => done({ code: error?.code, says })));
  assert.equal(code, 1);
  assert.match(says, new RegExp(`Error: ${SAID.error}`));
  assert.ok(!says.includes(keys.good));
});
