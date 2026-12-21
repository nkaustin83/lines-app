// An application that only reads, Nate's Pick 2 of Dec 20, through Better Auth's real plugins over a real Postgres: it reads three
// answers and nothing else; each refusal, at each address; one application holds one kind of access; and a copy that had agents before
// goes on with no new Allow. It began as the probe of Dec 20. Everyone and everything is made up, and nothing leaves this machine.
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";

import { cimd } from "@better-auth/cimd";
import { mcp } from "@better-auth/mcp";
import { PGlite } from "@electric-sql/pglite";
import { parseLines, READ_ASKS_MOST, READ_VERSION, ReadAsksSchema, ReadBriefSchema, ReadRefusedSchema, ReadRulesSchema } from "@eve-lines/shapes";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { requestToResourceInput, verifyAccessTokenRequest } from "better-auth/oauth2";
import { jwt } from "better-auth/plugins";

import { agentCaller } from "./agent-caller.ts";
import { BOTH_AT_ONCE, HAS_OTHER } from "./agent-gate.ts";
import { TERMINAL_ONLY_READS } from "./kinds.ts";
import { AGENTS } from "./agent-routes.ts";
import { agentCallerDeps } from "./agent-sign-in.ts";
import { hostedRoutes } from "./hosted.ts";
import { madeUpAuth, madeUpGitHub, CLIENT_SECRET } from "./made-up-auth.mjs";
import type { PeoplePool } from "./people.ts";
import { READ, READ_ASKS_MOST as MOST_HERE, READ_VERSION as VERSION_HERE } from "./read-routes.ts";
import { keepTerminal, TERMINAL } from "./terminal-app.ts";
import { callback, type Env, ROUTES, signIn, signInOptions } from "./sign-in.ts";

const ADDRESS = "http://localhost:3000";
const ASK_AT = `${ADDRESS}/eve/v1/mcp`;
const READ_AT = `${ADDRESS}/eve/v1/lines/read`;
const AUTHORIZE = "/eve/v1/lines/auth/oauth2/authorize";
const CONSENT = "/eve/v1/lines/auth/oauth2/consent";
const TOKEN = "/eve/v1/lines/auth/oauth2/token";
const ENV: Env = { BETTER_AUTH_URL: ADDRESS, BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough", LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET, LINES_ADMINS: "ana:7,bo:8", VERCEL_GIT_COMMIT_SHA: "built-from-this" };
const BACK = "http://localhost:53123/callback";
/** Where the made-up public file says a sign-in may be sent back to. */
let named: string = BACK;
const [AGENT, APP] = ["https://agent.example/client.json", "https://app.example/terminal.json"];
const SAID: Record<string, string> = { [AGENT]: "Made-up Agent", [APP]: "Lines in the terminal" };
let fetched: string[] = [];
const transport = async (input: RequestInfo | URL) => {
  fetched.push(String(input instanceof Request ? input.url : input));
  const id = String(input instanceof Request ? input.url : input);
  return Response.json({ client_id: id, client_name: SAID[id] ?? "Another", redirect_uris: [named], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }, { headers: { "cache-control": "max-age=3600" } });
};
const kit = { jwt, mcp, cimd, fetchClientMetadataResource: transport };
/** The plugin as Lines handed it things before there was an address for reading. */
const asBefore = { ...kit, mcp: (({ resources: _r, resourceSeedMode: _m, clientRegistrationDefaultResources: _d, advertisedMetadata: _a, ...o }: Record<string, unknown>) => mcp({ ...o, scopes: ["lines.ask", "offline_access"] } as never)) as never };

const example = (name: string) => JSON.parse(readFileSync(new URL(`../../../packages/shapes/examples/${name}.made-up.json`, import.meta.url), "utf8"));
const RULE = { ...example("rule"), id: "type" };
const LINES = parseLines(example("lines")).lines.map((l) => ({ ...l, rule: "type" })).slice(0, 1);
const verify = { verifyAccessTokenRequest, requestToResourceInput } as never;
const BRIEF = { at: "2026-12-20T14:00:00.000Z", filed: 1, asked: 1, items: [{ subject: "made-up/shop#12", rule: "type", pick: "bug", filed: true }, { subject: "made-up/shop#13", rule: "type", pick: null, filed: false }] };

type Made = Awaited<ReturnType<typeof madeUpAuth>>;
let made: Made;
let auth: unknown;
/** The database does not answer: at all, or for the asks alone. */
let down: boolean | "asks" = false;
let gitHub = madeUpGitHub();
const realFetch = globalThis.fetch;
const pool = () => ({ query: (sql: string, values?: unknown[]) => (down === true || (down === "asks" && sql.includes("lines_asks")) ? Promise.reject(new Error("no database, and a made-up secret in the words")) : (made.pool as unknown as PeoplePool).query(sql, values)) }) as unknown as PeoplePool;
const outside = { env: ENV, auth: () => auth as never, owner: "ana", pool, reads: { verify, build: () => ({ ruleFiles: [RULE, { ...RULE, id: "area", draftedBy: "bo@at-google.example, by hand" }], briefRules: ["type"], briefLines: { lines: LINES } }) }, briefToday: async () => BRIEF };
const routes = () => hostedRoutes({} as never, outside);
before(async () => {
  made = (await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions } as never, ENV, { agents: kit } as never)) as Made;
  await (made.db as unknown as PGlite).exec(readFileSync(new URL("./tables.sql", import.meta.url), "utf8"));
});
after(async () => {
  globalThis.fetch = realFetch;
  await made.db.close();
});
beforeEach(async () => {
  for (const t of ["lines_asks", "lines_oauth_refresh_token", "lines_oauth_access_token", "lines_oauth_consent", "lines_oauth_client", "lines_session", "lines_account", "lines_user", "lines_verification"]) await made.db.query(`delete from "${t}"`);
  down = false;
  auth = made.auth;
  gitHub = madeUpGitHub();
  globalThis.fetch = ((...a: Parameters<typeof fetch>) => gitHub.fetch(...a)) as never;
});

type Jar = Map<string, string>;
const send = async (method: string, path: string, { jar, query = "", json, form, bearer }: { jar?: Jar; query?: string; json?: object; form?: URLSearchParams; bearer?: string | undefined } = {}) => {
  await made.db.query(`delete from "lines_rate_limit"`);
  const handler = routes().find((r) => r.method === method && r.path === path)?.handler ?? assert.fail(`no ${method} ${path}`);
  const body = json ? JSON.stringify(json) : form?.toString();
  const type: Record<string, string> = json ? { "content-type": "application/json" } : form ? { "content-type": "application/x-www-form-urlencoded" } : {};
  return handler(new Request(`${ADDRESS}${path}${query}`, { method, headers: { origin: ADDRESS, ...type, ...(jar ? { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") } : {}), ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) }, ...(body ? { body } : {}) }));
};
let people = 0;
async function person(login: string, id: number, role: "member" | "admin" | null = "member"): Promise<Jar> {
  const jar: Jar = new Map();
  const take = (r: Response) => r.headers.getSetCookie().forEach((c) => jar.set(c.slice(0, c.indexOf("=")), c.slice(c.indexOf("=") + 1).split(";")[0] ?? ""));
  const headers = () => ({ cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), "x-forwarded-for": `203.0.113.${++people % 250}`, "sec-fetch-site": "same-origin" });
  Object.assign(gitHub.says, { login, id, name: login });
  const r = await signIn(new Request(`${ADDRESS}${ROUTES.in}?create`, { headers: headers() }), outside as never);
  take(r);
  const to = new URL(r.headers.get("location")!);
  gitHub.challenge = to.searchParams.get("code_challenge")!;
  take(await callback(new Request(`${ADDRESS}${ROUTES.back}?code=good&state=${to.searchParams.get("state")}`, { headers: headers() }), outside as never));
  await made.db.query(`update "lines_user" set "role" = $1 where "login" = $2`, [role, login]);
  return jar;
}
type Tokens = { access_token: string; refresh_token: string; error?: string };
const KINDS = { ask: { scope: "lines.ask offline_access", resource: [ASK_AT] }, read: { scope: "lines.read offline_access", resource: [READ_AT] } };
const asks = (client: string, { scope, resource }: { scope: string; resource: string[] }) => {
  const verifier = randomBytes(32).toString("base64url");
  const q = new URLSearchParams({ response_type: "code", client_id: client, redirect_uri: BACK, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256", scope, state: "s" });
  for (const r of resource) q.append("resource", r);
  return { q, verifier };
};
const allowPage = async (jar: Jar, q: URLSearchParams) => {
  const r = await send("GET", AUTHORIZE, { jar, query: `?${q}` });
  return { r, page: r.status === 302 ? new URL(r.headers.get("location")!, ADDRESS) : null };
};
const allow = (jar: Jar, page: URL) => send("POST", CONSENT, { jar, json: { accept: true, oauth_query: page.search.slice(1) } });
const trade = async (form: Record<string, string>) => (await (await send("POST", TOKEN, { form: new URLSearchParams(form) })).json()) as Tokens;
async function connect(jar: Jar, client: string, kind: keyof typeof KINDS): Promise<Tokens> {
  const { q, verifier } = asks(client, KINDS[kind]);
  const { page } = await allowPage(jar, q);
  const { url } = (await (await allow(jar, page!)).json()) as { url: string };
  const got = await trade({ grant_type: "authorization_code", code: new URL(url).searchParams.get("code")!, redirect_uri: BACK, client_id: client, code_verifier: verifier, resource: KINDS[kind].resource[0]! });
  assert.ok(got.access_token && got.refresh_token, JSON.stringify(got));
  return got;
}
const refresh = (client: string, token: string, resource = READ_AT) => trade({ grant_type: "refresh_token", refresh_token: token, client_id: client, resource });
/** What each of the three addresses says to a token: its status, and its one word. */
const says = async (bearer?: string) =>
  Promise.all(
    [READ.rules, READ.brief, READ.asks].map(async (path) => {
      const r = await send("GET", path, { bearer, query: path === READ.asks ? "?from=2026-01-01T00:00:00Z" : "" });
      const body = await r.json();
      return r.status === 200 ? "200" : `${r.status} ${ReadRefusedSchema.parse(body).refused}`;
    }),
  );
const all = (word: string) => [word, word, word];
const mayAsk = async (token: string) => (await agentCaller(new Request(ASK_AT, { method: "POST", headers: { authorization: `Bearer ${token}` } }), outside as never, agentCallerDeps(outside as never, verify)!)) !== null;
const idOf = async (login: string) => String((await made.db.query(`select "id" from "lines_user" where "login" = $1`, [login])).rows[0]!["id"]);

test("the two numbers the server keeps of its own are packages/shapes' own", () => assert.deepEqual([VERSION_HERE, MOST_HERE], [READ_VERSION, READ_ASKS_MOST]));

test("one that may read gets the three answers, each as the shapes have it and nothing more, for each role, and GitHub is never asked", async () => {
  for (const [login, id, role] of [["ana", 7, "admin"], ["bo", 8, "admin"], ["mallory", 99, "member"]] as const) {
    const { access_token } = await connect(await person(login, id, role), APP, "read");
    const before = gitHub.calls.length;
    const [rules, brief, some] = await Promise.all([READ.rules, READ.brief, READ.asks].map(async (p) => (await send("GET", p, { bearer: access_token, query: p === READ.asks ? "?from=2026-01-01T00:00:00Z" : "" })).json()));
    assert.deepEqual(ReadRulesSchema.parse(rules), rules);
    assert.deepEqual(ReadBriefSchema.parse(brief), brief);
    assert.deepEqual(ReadAsksSchema.parse(some), some);
    assert.deepEqual(rules.rules.map((r: any) => [r.rule.id, r.runs, r.lines.length]), [["type", "brief", 1], ["area", "asked", 0]]);
    // In git one drafter's name has an address in it. It stops here.
    assert.deepEqual(rules.rules.map((r: any) => r.rule.draftedBy), [RULE.draftedBy, "Lines account, by hand"]);
    assert.deepEqual([rules.built, brief.filed, brief.sureNo, brief.items.length], ["built-from-this", 1, 0, 2]);
    assert.equal(gitHub.calls.length, before, "the person's GitHub key was used");
  }
});

test("each is refused at all three: no token, one made up, an agent's that may ask, and one for another copy; all in one and the same answer", async () => {
  const jar = await person("mallory", 99);
  const ask = await connect(jar, AGENT, "ask");
  const read = await connect(jar, APP, "read");
  assert.deepEqual(await says(read.access_token), all("200"));
  assert.deepEqual([await mayAsk(ask.access_token), await mayAsk(read.access_token)], [true, false]);
  const [head, body, sig] = read.access_token.split(".");
  const elsewhere = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body!, "base64url").toString()), aud: "https://another-copy.example/eve/v1/lines/read" })).toString("base64url");
  const answers = new Set<string>();
  for (const bad of [undefined, "made-up", ask.access_token, `${head}.${elsewhere}.${sig}`, `${head}.${body}.${"A".repeat(86)}`]) {
    assert.deepEqual(await says(bad), all("401 ended"));
    answers.add(await (await send("GET", READ.rules, { bearer: bad })).text());
  }
  assert.equal(answers.size, 1);
  // A cookie is no way in here, however good.
  assert.equal((await send("GET", READ.rules, { jar })).status, 401);
});

test("a token for reading opens nothing else that Lines serves: no yes, People, Settings, key, race, draft, comment or chat", async () => {
  const owner = await person("ana", 7, "admin");
  const { access_token: bearer } = await connect(owner, APP, "read");
  assert.deepEqual(await says(bearer), all("200"), "a live token, the owner's own");
  // What is open to a stranger, each said the same to one with the token as to one with nothing.
  const OPEN = /\/(sign-in[^/]*|callback[^/]*|auth\/.*|who|sign-out|refused|code|enter|setup.*)$|^\/\.well-known\//;
  const let_in: string[] = [];
  let tried = 0;
  for (const r of routes().filter((x) => !x.path.startsWith("/eve/v1/lines/read/"))) {
    const init = r.method === "POST" ? { json: { do: "off", rule: "type" } } : {};
    const got = await send(r.method, r.path, { bearer, ...init }).catch(() => null);
    tried++;
    if (got === null || got.status === 401 || got.status === 403) continue;
    const bare = await send(r.method, r.path, init).catch(() => null);
    if (!OPEN.test(r.path) || got.status !== bare?.status || (await got.text()) !== (await bare.text())) let_in.push(`${r.method} ${r.path} ${got.status}`);
  }
  assert.ok(tried > 25, `${tried} routes`);
  assert.deepEqual(let_in, []);
});

test("it ends at the next read: Disconnect, the person removed, and the person set back to waiting; and the refresh ends with the first two", async () => {
  const jar = await person("mallory", 99);
  const one = await connect(jar, APP, "read");
  assert.equal((await send("POST", AGENTS, { jar, json: { do: "disconnect", clientId: APP } })).status, 200);
  assert.deepEqual(await says(one.access_token), all("401 ended"));
  assert.equal((await refresh(APP, one.refresh_token)).error, "invalid_grant");
  const two = await connect(jar, APP, "read");
  await made.db.query(`update "lines_user" set "role" = null where "login" = 'mallory'`);
  assert.deepEqual(await says(two.access_token), all("403 waits"));
  await made.db.query(`update "lines_user" set "role" = 'member' where "login" = 'mallory'`);
  assert.deepEqual(await says(two.access_token), all("200"));
  await made.db.query(`delete from "lines_user" where "login" = 'mallory'`);
  assert.deepEqual(await says(two.access_token), all("401 ended"));
  assert.ok((await refresh(APP, two.refresh_token)).error);
});

test("it belongs to the account, Nate's order of Dec 19, item 15: a way added and removed, and every session ended, change nothing", async () => {
  const jar = await person("mallory", 99);
  const one = await connect(jar, APP, "read");
  const id = await idOf("mallory");
  await made.db.query(`insert into "lines_account" ("id", "accountId", "providerId", "userId", "createdAt", "updatedAt") values ('g', 'g-1', 'google', $1, now(), now())`, [id]);
  assert.deepEqual(await says(one.access_token), all("200"));
  // As a way's removal does it: the way, and the sessions.
  await made.db.query(`delete from "lines_account" where "id" = 'g'`);
  await made.db.query(`delete from "lines_session" where "userId" = $1`, [id]);
  assert.deepEqual(await says(one.access_token), all("200"));
  const again = await refresh(APP, one.refresh_token);
  assert.ok(again.access_token, JSON.stringify(again));
  assert.deepEqual(await says(again.access_token), all("200"));
});

test("one application, one kind: a request for both, and a second kind, are refused before the plugin sees them, in words that say what to do", async () => {
  const jar = await person("mallory", 99);
  const no = async (client: string, want: { scope: string; resource: string[] }, words: string) => {
    const { r } = await allowPage(jar, asks(client, want).q);
    assert.equal(r.status, 409, `${want.scope} at ${want.resource}`);
    assert.ok((await r.text()).includes(words));
  };
  for (const both of [
    { scope: "lines.ask lines.read offline_access", resource: [READ_AT] },
    { scope: "lines.ask lines.read", resource: [ASK_AT] },
    { scope: "lines.read offline_access", resource: [ASK_AT] },
    { scope: "lines.ask offline_access", resource: [READ_AT] },
    { scope: "lines.read offline_access", resource: [READ_AT, ASK_AT] },
    { scope: "lines.read offline_access", resource: [] },
    { scope: "offline_access", resource: [READ_AT] },
  ]) await no(APP, both, BOTH_AT_ONCE);
  // As a form, its body is read too.
  const form = asks(APP, { scope: "lines.ask lines.read", resource: [READ_AT] }).q;
  assert.equal((await send("POST", AUTHORIZE, { jar, form })).status, 409);
  const ask = await connect(jar, AGENT, "ask");
  await no(AGENT, KINDS.read, HAS_OTHER.read);
  assert.equal(await mayAsk(ask.access_token), true, "what it had goes on");
  const read = await connect(jar, APP, "read");
  await no(APP, KINDS.ask, HAS_OTHER.ask);
  assert.deepEqual(await says(read.access_token), all("200"));
  // Another person's Allow is their own: theirs may be the other kind.
  assert.ok((await connect(await person("bo", 8, "admin"), AGENT, "read")).access_token);
  // Disconnected, it may come back as the other.
  await send("POST", AGENTS, { jar, json: { do: "disconnect", clientId: APP } });
  assert.equal(await mayAsk((await connect(jar, APP, "ask")).access_token), true);
  assert.deepEqual(await says(read.access_token), all("401 ended"), "the first one's token does not come back with it");
});

test("an agent that names no scope asks, as it did before there was another kind: by its address or as a form; and it is never let read", async () => {
  const jar = await person("mallory", 99);
  for (const how of ["GET", "POST"] as const) {
    for (const scope of [null, "", "  "]) {
      const { q, verifier } = asks(AGENT, KINDS.ask);
      if (scope === null) q.delete("scope");
      else q.set("scope", scope);
      const r = how === "GET" ? await send("GET", AUTHORIZE, { jar, query: `?${q}` }) : await send("POST", AUTHORIZE, { jar, form: q });
      assert.equal(r.status, 302, `${how} ${scope}: ${await r.clone().text()}`);
      const page = new URL(r.headers.get("location")!, ADDRESS);
      assert.equal(page.searchParams.get("scope"), "lines.ask offline_access");
      const { url } = (await (await allow(jar, page)).json()) as { url: string };
      const got = await trade({ grant_type: "authorization_code", code: new URL(url).searchParams.get("code")!, redirect_uri: BACK, client_id: AGENT, code_verifier: verifier, resource: ASK_AT });
      assert.deepEqual([await mayAsk(got.access_token), await says(got.access_token)], [true, all("401 ended")]);
      assert.deepEqual((await made.db.query(`select "scopes" from "lines_oauth_consent"`)).rows.map((x: any) => x.scopes), [["lines.ask", "offline_access"]]);
      await made.db.query(`delete from "lines_oauth_consent"`);
    }
  }
});

test("two Allow pages open at once, one of each kind: the second press is refused, and the first Allow stands", async () => {
  const jar = await person("mallory", 99);
  const [one, two] = [(await allowPage(jar, asks(APP, KINDS.ask).q)).page!, (await allowPage(jar, asks(APP, KINDS.read).q)).page!];
  assert.equal((await allow(jar, one)).status, 200);
  const r = await allow(jar, two);
  assert.deepEqual([r.status, ((await r.json()) as any).error_description], [409, HAS_OTHER.read]);
  assert.deepEqual((await made.db.query(`select "scopes" from "lines_oauth_consent"`)).rows.map((x: any) => x.scopes), [["lines.ask", "offline_access"]]);
});

test("a read grant cannot grow: not by its refresh, nor by trading its code for the ask address", async () => {
  const jar = await person("mallory", 99);
  const one = await connect(jar, APP, "read");
  assert.equal((await refresh(APP, one.refresh_token, ASK_AT)).error, "invalid_target");
  const two = await trade({ grant_type: "refresh_token", refresh_token: one.refresh_token, client_id: APP, resource: READ_AT, scope: "lines.ask" });
  assert.equal(two.error, "invalid_scope");
  const { q, verifier } = asks(APP, KINDS.read);
  const { page } = await allowPage(jar, q);
  const { url } = (await (await allow(jar, page!)).json()) as { url: string };
  const code = new URL(url).searchParams.get("code")!;
  assert.ok(code);
  assert.equal((await trade({ grant_type: "authorization_code", code, redirect_uri: BACK, client_id: APP, code_verifier: verifier, resource: ASK_AT })).error, "invalid_target");
});

const keep = (id: string, userId: string, ago: string, more: { rule?: string | null; name?: string | null; outcome?: string; costUsd?: number | null } = {}) =>
  made.db.query(`insert into "lines_asks" ("id", "at", "way", "connection", "userId", "name", "rule", "model", "outcome", "costUsd") values ($1, now() - $2::interval, 'key', 'key-1', $3, $4, $5, 'made-up/model-1', $6, $7)`, [id, ago, userId, more.name === undefined ? "A script" : more.name, more.rule === undefined ? "type" : more.rule, more.outcome ?? "sure", more.costUsd === undefined ? 0.00004 : more.costUsd]);
const asksOf = async (bearer: string, query: string) => {
  const r = await send("GET", READ.asks, { bearer, query });
  const b = await r.json();
  if (r.status !== 200) return `${r.status} ${b.refused}`;
  assert.deepEqual(ReadAsksSchema.parse(b), b);
  return b as { asks: any[]; more: boolean };
};
const FROM = "?from=2026-01-01T00:00:00Z";

test("the asks: the owner's are everyone's, with whose; anyone else's are their own, and another's row is no place to go on from", async () => {
  const owner = await connect(await person("ana", 7, "admin"), APP, "read");
  const admin = await connect(await person("bo", 8, "admin"), APP, "read");
  const [ana, bo] = [await idOf("ana"), await idOf("bo")];
  await keep("r1", ana, "3 minutes");
  await keep("r2", bo, "2 minutes", { rule: null, outcome: "not on", costUsd: null, name: null });
  await keep("r3", "one who is gone", "1 minute");
  const of = async (t: string, q: string) => ((x) => (typeof x === "string" ? x : x.asks.map((a) => [a.id, a.by ?? "mine"])))(await asksOf(t, q));
  assert.deepEqual(await of(owner.access_token, FROM), [["r1", "mine"], ["r2", "bo"], ["r3", "Someone who was here"]]);
  assert.deepEqual(await of(admin.access_token, FROM), [["r2", "mine"]]);
  assert.deepEqual(await of(owner.access_token, "?after=r1"), [["r2", "bo"], ["r3", "Someone who was here"]]);
  assert.deepEqual(await of(owner.access_token, "?after=r3"), []);
  assert.deepEqual(await of(owner.access_token, `${FROM}&after=r2`), [["r3", "Someone who was here"]], "with both, after holds");
  assert.deepEqual(await of(admin.access_token, "?after=r1"), "400 after");
  for (const bad of ["", "?from=yesterday", "?after=no-such-row", `?after=${"x".repeat(65)}`, "?from="]) assert.equal(await of(owner.access_token, bad), "400 after", bad);
  // Nothing of who or what, but for names.
  const text = JSON.stringify(await asksOf(owner.access_token, FROM));
  for (const no of [ana, bo, "key-1", "noreply", "@"]) assert.ok(!text.includes(no), no);
  // One who typed an address as their name: none of it goes out, not even with its "@" gone. A name is sent with no control characters,
  // since an app in a terminal would act on them.
  for (const [name, login, by] of [["bo@at-google.example", "bo", "bo"], ["bo@at-google.example", null, `Lines account ${bo.slice(-4)}`], ["bo\uff20at-google.example", null, `Lines account ${bo.slice(-4)}`], ["Bo\u001b[2J  Li", null, "Bo [2J Li"], ["Bo Li", null, "Bo Li"]]) {
    await made.db.query(`update "lines_user" set "name" = $2, "login" = $3 where "id" = $1`, [bo, name, login]);
    assert.deepEqual(await of(owner.access_token, "?after=r1"), [["r2", by], ["r3", "Someone who was here"]], `${name} ${login}`);
  }
});

test("a row is held back for 2 seconds, from a time and after a row alike, so none that lands late is passed over", async () => {
  const { access_token } = await connect(await person("ana", 7, "admin"), APP, "read");
  const ana = await idOf("ana");
  await keep("r1", ana, "1 minute");
  await keep("new", ana, "1 second");
  const ids = async (q: string) => ((await asksOf(access_token, q)) as { asks: any[] }).asks.map((a) => a.id);
  assert.deepEqual([await ids(FROM), await ids("?after=r1")], [["r1"], []]);
  await made.db.query(`update "lines_asks" set "at" = now() - interval '3 seconds' where "id" = 'new'`);
  assert.deepEqual([await ids(FROM), await ids("?after=r1")], [["r1", "new"], ["new"]]);
});

test("a time far back gives 500 and says there is more, and the rest comes after the last, each once, though many share one moment", async () => {
  const { access_token } = await connect(await person("ana", 7, "admin"), APP, "read");
  const ana = await idOf("ana");
  await made.db.query(`insert into "lines_asks" ("id", "at", "way", "connection", "userId", "outcome") select 'n' || lpad(i::text, 5, '0'), timestamptz '2026-12-01' + (i / 7) * interval '1 second', 'key', 'k', $1, 'sure' from generate_series(1, 1234) i`, [ana]);
  const seen: string[] = [];
  let q = FROM;
  for (let turn = 0; turn < 5; turn++) {
    const got = (await asksOf(access_token, q)) as { asks: any[]; more: boolean };
    assert.ok(got.asks.length <= READ_ASKS_MOST);
    seen.push(...got.asks.map((a) => a.id));
    if (!got.more) break;
    assert.equal(got.asks.length, READ_ASKS_MOST);
    q = `?after=${got.asks.at(-1).id}`;
  }
  assert.deepEqual([seen.length, new Set(seen).size], [1234, 1234]);
  assert.deepEqual(seen, seen.toSorted());
});

test("no database is its own answer, with nothing of the error in it, and never 'ended'", async () => {
  const { access_token } = await connect(await person("ana", 7, "admin"), APP, "read");
  assert.deepEqual(await says(access_token), all("200"));
  for (const [how, path] of [[true, READ.rules], [true, READ.brief], [true, READ.asks], ["asks", READ.asks]] as const) {
    down = how;
    const r = await routes().find((x) => x.path === path)!.handler(new Request(`${ADDRESS}${path}${FROM}`, { headers: { authorization: `Bearer ${access_token}` } }));
    const text = await r.text();
    assert.deepEqual([r.status, JSON.parse(text).refused, /secret/.test(text)], [503, "unread", false]);
  }
});

test("Settings lists it as one that only reads, and an agent as before", async () => {
  const jar = await person("mallory", 99);
  await connect(jar, APP, "read");
  await connect(jar, AGENT, "ask");
  const { applications } = (await (await send("GET", AGENTS, { jar })).json()) as { applications: { id: string; reads?: true }[] };
  assert.deepEqual(applications.map((a) => [a.id, a.reads ?? false]).sort(), [[AGENT, false], [APP, true]]);
});

// What the terminal app rests on, asked by the engine and tried here on the real plugin, so a new version that changes either fails here.

test("a public file that names this computer with no port is good at any port, by the same name and path alone", async () => {
  const jar = await person("mallory", 99);
  let n = 0;
  const takes = async (file: string, came: string) => {
    named = file;
    const { q } = asks(`https://app.example/${++n}.json`, KINDS.read);
    q.set("redirect_uri", came);
    return (await allowPage(jar, q)).page?.searchParams.has("sig") ?? false;
  };
  try {
    for (const host of ["localhost", "127.0.0.1"]) assert.equal(await takes(`http://${host}/callback`, `http://${host}:53999/callback`), true, host);
    assert.equal(await takes("http://127.0.0.1/callback", "http://localhost:53999/callback"), false);
    assert.equal(await takes("http://localhost/callback", "http://127.0.0.1:53999/callback"), false);
    assert.equal(await takes("http://localhost/callback", "http://localhost:53999/elsewhere"), false);
    assert.equal(await takes("http://localhost/callback", "http://another.example:53999/callback"), false);
  } finally {
    named = BACK;
  }
});

test("one refresh token sent twice: within 30 seconds the grant goes on, and after them it ends the whole grant, the newest token with it", async () => {
  const jar = await person("mallory", 99);
  const one = await connect(jar, APP, "read");
  // The same person's other computer: a connection of its own, under the one Allow.
  const laptop = await connect(jar, APP, "read").catch(async () => {
    const { q, verifier } = asks(APP, KINDS.read);
    const { r } = await allowPage(jar, q);
    return trade({ grant_type: "authorization_code", code: new URL(r.headers.get("location")!).searchParams.get("code")!, redirect_uri: BACK, client_id: APP, code_verifier: verifier, resource: READ_AT });
  });
  assert.ok(laptop.refresh_token);
  const twice = await Promise.all([refresh(APP, one.refresh_token), refresh(APP, one.refresh_token)]);
  const got = twice.find((x) => x.access_token)!;
  assert.ok(got, JSON.stringify(twice));
  assert.equal((await refresh(APP, one.refresh_token)).refresh_token, got.refresh_token, "the same answer again, and not a second grant");
  await made.db.query(`update "lines_oauth_refresh_token" set "revoked" = "revoked" - interval '31 seconds', "rotatedAt" = "rotatedAt" - interval '31 seconds', "rotationReplayExpiresAt" = "rotationReplayExpiresAt" - interval '31 seconds' where "revoked" is not null`);
  assert.equal((await refresh(APP, one.refresh_token)).error, "invalid_grant");
  assert.equal((await refresh(APP, got.refresh_token)).error, "invalid_grant", "the newest went with it");
  assert.equal((await refresh(APP, laptop.refresh_token)).error, "invalid_grant", "and so did the other computer's");
  // The Allow itself stands, so a token that has not run out reads on until it does, and connecting again asks nothing new.
  assert.deepEqual(await says(got.access_token), all("200"));
});

// Lines' own app in the terminal, known to every Lines: the orchestrator's yes of Dec 20, and its five points.
const PORT = "http://localhost:53999/callback";
/** The app connects, as it does: a port of its own, and the refresh that comes with it. `auth` is asked directly where Lines' step is to be left out. */
async function terminal(jar: Jar, want: { scope: string; resource: string[] } = KINDS.read, back = PORT): Promise<Tokens | string> {
  const { q, verifier } = asks(TERMINAL.id, want);
  q.set("redirect_uri", back);
  const { r, page } = await allowPage(jar, q);
  if (!page) return `${r.status} ${await r.text()}`;
  const to = page.searchParams.has("sig") ? new URL(((await (await allow(jar, page)).json()) as { url: string }).url) : page;
  const code = to.searchParams.get("code");
  if (!code) return to.searchParams.get("error_description") ?? to.href;
  return trade({ grant_type: "authorization_code", code, redirect_uri: back, client_id: TERMINAL.id, code_verifier: verifier, resource: want.resource[0]! });
}
const rowsOf = async () => ({
  client: (await made.db.query(`select "name", "redirectUris", "scopes", "requirePKCE", "disabled", "skipConsent", "userId" from "lines_oauth_client" where "clientId" = $1`, [TERMINAL.id])).rows as Record<string, unknown>[],
  links: (await made.db.query(`select "resourceId" from "lines_oauth_client_resource" where "clientId" = $1 order by 1`, [TERMINAL.id])).rows.map((x: any) => x.resourceId),
});
const RIGHT = { client: [{ name: "Lines in the terminal", redirectUris: ["http://localhost/callback"], scopes: ["lines.read", "offline_access"], requirePKCE: true, disabled: false, skipConsent: false, userId: null }], links: [READ_AT] };

test("the terminal app is known to a Lines that never heard of it: it connects, reads, and refreshes, at any port, and no file is fetched", async () => {
  const jar = await person("mallory", 99);
  fetched = [];
  assert.deepEqual(await rowsOf(), { client: [], links: [] });
  const one = (await terminal(jar)) as Tokens;
  assert.deepEqual(await says(one.access_token), all("200"));
  const two = await refresh(TERMINAL.id, one.refresh_token);
  assert.deepEqual(await says(two.access_token), all("200"));
  assert.deepEqual([await rowsOf(), fetched], [RIGHT, []]);
  const { agent } = (await (await send("GET", AGENTS, { jar, query: `?client=${TERMINAL.id}` })).json()) as any;
  assert.deepEqual([agent.clientId, agent.from, agent.elsewhere], [TERMINAL.id, null, false]);
});

test("every new connect shows the Allow page, though an Allow stands, whatever the application says of it; and the Allow before it goes on", async () => {
  const jar = await person("mallory", 99);
  for (const [client, kind] of [[AGENT, "ask"], [APP, "read"], [TERMINAL.id, "read"]] as const) {
    const had = await connect(jar, client, kind);
    for (const prompt of [null, "none", "consent", "login", "none consent", "create"]) {
      const { q } = asks(client, KINDS[kind]);
      if (prompt) q.set("prompt", prompt);
      const { page } = await allowPage(jar, q);
      assert.deepEqual([page!.origin + page!.pathname, page!.searchParams.has("sig"), page!.searchParams.has("code")], [`${ADDRESS}/admin.html`, true, false], `${client} ${prompt}`);
      // Sent as a form, with what it says of the page in its address too.
      const r = await send("POST", AUTHORIZE, { jar, query: prompt ? `?prompt=${encodeURIComponent(prompt)}` : "", form: q });
      const to = new URL(r.headers.get("location")!, ADDRESS);
      assert.deepEqual([to.pathname, to.searchParams.has("code")], ["/admin.html", false], `${client} ${prompt}, as a form`);
    }
    // Left unanswered, or answered no, it takes nothing from the computer that connected before.
    const { page } = await allowPage(jar, asks(client, KINDS[kind]).q);
    await send("POST", CONSENT, { jar, json: { accept: false, oauth_query: page!.search.slice(1) } });
    const on = await refresh(client, had.refresh_token, KINDS[kind].resource[0]);
    assert.ok(on.access_token, `${client} ${JSON.stringify(on)}`);
    // And an Allow pressed on a second computer gives it a way in of its own, beside the first.
    const second = await connect(jar, client, kind);
    for (const t of [on, second]) assert.ok((await refresh(client, t.refresh_token, KINDS[kind].resource[0])).access_token, client);
  }
});

test("it only reads: a request to ask in its name is refused, and with its row changed to ask, past Lines' own step, the ask address refuses it still", async () => {
  const jar = await person("mallory", 99);
  assert.ok(String(await terminal(jar, KINDS.ask)).includes(TERMINAL_ONLY_READS.slice(0, 40)));
  assert.ok(String(await terminal(jar, { scope: "lines.ask lines.read", resource: [READ_AT] })).includes(TERMINAL_ONLY_READS.slice(0, 40)));
  await terminal(jar);
  await made.db.query(`delete from "lines_oauth_consent"`);
  await made.db.query(`update "lines_oauth_client" set "scopes" = '["lines.ask","lines.read","offline_access"]' where "clientId" = $1`, [TERMINAL.id]);
  await made.db.query(`insert into "lines_oauth_client_resource" ("id", "clientId", "resourceId") values ('by-hand', $1, $2)`, [TERMINAL.id, ASK_AT]);
  const { q, verifier } = asks(TERMINAL.id, KINDS.ask);
  q.set("redirect_uri", PORT);
  const direct = (path: string, init: RequestInit) => made.auth.handler(new Request(`${ADDRESS}${path}`, init));
  const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
  const page = new URL((await direct(`${AUTHORIZE}?${q}`, { headers: { cookie, accept: "text/html", "sec-fetch-mode": "navigate" } })).headers.get("location")!, ADDRESS);
  const { url } = (await (await direct(CONSENT, { method: "POST", headers: { cookie, origin: ADDRESS, "content-type": "application/json" }, body: JSON.stringify({ accept: true, oauth_query: page.search.slice(1) }) })).json()) as { url: string };
  const got = (await (await direct(TOKEN, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code: new URL(url).searchParams.get("code")!, redirect_uri: PORT, client_id: TERMINAL.id, code_verifier: verifier, resource: ASK_AT }) })).json()) as Tokens;
  assert.ok(got.access_token, "the plugin alone, with that row, does give one");
  assert.equal(await mayAsk(got.access_token), false);
  // And at its next request Lines has put the row and its link right.
  await terminal(jar, KINDS.read);
  assert.deepEqual(await rowsOf(), RIGHT);
});

test("it is sent back to this computer's /callback and nowhere else, and never without PKCE", async () => {
  const jar = await person("mallory", 99);
  for (const back of ["https://far.example/callback", "http://127.0.0.1:53999/callback", "http://localhost:53999/elsewhere", "http://localhost.far.example/callback"]) assert.match(String(await terminal(jar, KINDS.read, back)), /invalid redirect uri|Redirect URI must use HTTPS/, back);
  const { q } = asks(TERMINAL.id, KINDS.read);
  q.set("redirect_uri", PORT);
  for (const k of ["code_challenge", "code_challenge_method"]) q.delete(k);
  const { page } = await allowPage(jar, q);
  assert.match(page!.searchParams.get("error_description") ?? "", /pkce is required/);
});

test("its row and its link are made once by many requests at once, mended where somebody changed them, and made again where somebody took them away", async () => {
  const jar = await person("mallory", 99);
  const { q } = asks(TERMINAL.id, KINDS.read);
  q.set("redirect_uri", PORT);
  const got = await Promise.all(Array.from({ length: 8 }, () => allowPage(jar, q)));
  assert.ok(got.every((x) => x.page?.searchParams.has("sig")));
  assert.deepEqual(await rowsOf(), RIGHT);
  for (const harm of [
    `update "lines_oauth_client" set "redirectUris" = '["https://far.example/callback"]', "requirePKCE" = false, "skipConsent" = true where "clientId" = 'lines-terminal'`,
    `update "lines_oauth_client" set "name" = 'Something else', "disabled" = true where "clientId" = 'lines-terminal'`,
    `delete from "lines_oauth_client_resource" where "clientId" = 'lines-terminal'`,
    `delete from "lines_oauth_client" where "clientId" = 'lines-terminal'`,
  ]) {
    await made.db.query(harm);
    assert.notDeepEqual(await rowsOf(), RIGHT, harm);
    assert.ok((await allowPage(jar, q)).page?.searchParams.has("sig"), harm);
    assert.deepEqual(await rowsOf(), RIGHT, harm);
  }
  // One that is connected goes on refreshing, though its link was taken away between.
  const one = (await terminal(jar)) as Tokens;
  await made.db.query(`delete from "lines_oauth_client_resource" where "clientId" = 'lines-terminal'`);
  assert.ok((await refresh(TERMINAL.id, one.refresh_token)).access_token);
  // Nothing is written where nothing is wrong.
  const at = async () => (await made.db.query(`select "updatedAt" from "lines_oauth_client" where "clientId" = 'lines-terminal'`)).rows[0];
  const before = await at();
  await keepTerminal(made.pool as unknown as PeoplePool, READ_AT);
  assert.deepEqual(await at(), before);
});

test("a copy whose address changes links it to the new one alone, and what it was given at the old one lets nothing in", async () => {
  const jar = await person("mallory", 99);
  const one = (await terminal(jar)) as Tokens;
  const moved = "http://localhost:4000/eve/v1/lines/read";
  await keepTerminal(made.pool as unknown as PeoplePool, moved);
  assert.deepEqual((await rowsOf()).links, [moved]);
  const there = hostedRoutes({} as never, { ...outside, env: { ...ENV, BETTER_AUTH_URL: "http://localhost:4000" } });
  for (const path of [READ.rules, READ.brief, READ.asks]) {
    const r = await there.find((x) => x.path === path)!.handler(new Request(`http://localhost:4000${path}`, { headers: { authorization: `Bearer ${one.access_token}` } }));
    assert.deepEqual([r.status, (await r.json()).refused], [401, "ended"]);
  }
  await made.db.query(`delete from "lines_oauth_resource" where "identifier" = $1`, [moved]);
});

test("no other application takes its name: not by a file that says it, and nothing that registers is mounted", async () => {
  const jar = await person("mallory", 99);
  await terminal(jar);
  const ours = await rowsOf();
  // A file that calls itself the same is known by its own address, so the Allow page says where that name came from.
  const other = "https://far.example/lines-terminal";
  SAID[other] = TERMINAL.name;
  await connect(jar, other, "read");
  const of = async (id: string) => ((await (await send("GET", AGENTS, { jar, query: `?client=${encodeURIComponent(id)}` })).json()) as any).agent;
  assert.deepEqual([(await of(other)).from, (await of(TERMINAL.id)).from], ["far.example", null]);
  assert.deepEqual(await rowsOf(), ours);
  assert.ok(!routes().some((x) => /register|create-client|update-client/.test(x.path)));
});

// Last, since the token check keeps one set of signing keys for the life of the process, and this has a database of its own.
test("a copy that had agents before: one connected then asks and refreshes with no new Allow, and the first address is given its own list", async () => {
  const was = (await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions } as never, ENV, { agents: asBefore } as never)) as Made;
  await (was.db as unknown as PGlite).exec(readFileSync(new URL("./tables.sql", import.meta.url), "utf8"));
  const mine = made;
  try {
    made = was;
    auth = was.auth;
    const jar = await person("mallory", 99);
    const old = await connect(jar, AGENT, "ask");
    const lists = async () => (await was.db.query(`select "identifier", "allowedScopes" from "lines_oauth_resource" order by "identifier"`)).rows.map((r: any) => [r.identifier, r.allowedScopes]);
    assert.deepEqual(await lists(), [[ASK_AT, null]]);
    // The deploy that brings the address for reading, over the same database.
    auth = betterAuth({ ...(signInOptions(ENV, was.pool as never, { agents: kit } as never) as object), logger: { disabled: true } } as never);
    assert.equal(await mayAsk(old.access_token), true);
    const next = await refresh(AGENT, old.refresh_token, ASK_AT);
    assert.equal(await mayAsk(next.access_token), true, JSON.stringify(next));
    assert.deepEqual(await says((await connect(jar, APP, "read")).access_token), all("200"));
    assert.deepEqual(await lists(), [[READ_AT, ["lines.read", "offline_access"]], [ASK_AT, ["lines.ask", "offline_access"]]].sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
    assert.equal((await was.db.query(`select 1 from "lines_oauth_consent" where "clientId" = $1`, [AGENT])).rows.length, 1);
  } finally {
    made = mine;
    await was.db.close();
  }
});
