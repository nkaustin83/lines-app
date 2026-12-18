// Lines as the sign-in server for agents, G2 redone, through Better Auth's real MCP and CIMD plugins, 1.7.30, over a real Postgres:
// a stranger and a person who waits make the server fetch nothing and are sent to sign in; a member connects an agent by its
// metadata address, presses Allow, and the agent gets a token for this copy's /eve/v1/mcp alone; agentCaller knows them; a refresh
// works until Disconnect, and fails after it. The agent's metadata comes from a stand-in transport that records each fetch.
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";

import { cimd } from "@better-auth/cimd";
import { mcp } from "@better-auth/mcp";
import { PGlite } from "@electric-sql/pglite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { requestToResourceInput, verifyAccessTokenRequest } from "better-auth/oauth2";
import { jwt } from "better-auth/plugins";

import { OAUTH } from "./agent-access.ts";
import { agentCaller } from "./agent-caller.ts";
import { AGENTS } from "./agent-routes.ts";
import { agentCallerDeps } from "./agent-sign-in.ts";
import { hostedRoutes } from "./hosted.ts";
import { madeUpAuth, madeUpGitHub, CLIENT_SECRET } from "./made-up-auth.mjs";
import type { PeoplePool } from "./people.ts";
import { callback, type Env, ROUTES, signIn, signInOptions } from "./sign-in.ts";

const ADDRESS = "http://localhost:3000";
const ENV: Env = { BETTER_AUTH_URL: ADDRESS, BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough", LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET, LINES_ADMINS: "ana,bo" };
const AGENT = "https://agent.example/client.json";
const BACK = "http://localhost:53123/callback";
const RESOURCE = `${ADDRESS}/eve/v1/mcp`;
const AUTH = `${ADDRESS}/eve/v1/lines/auth`;

/** Each address the server was made to fetch, and what the stand-in agent's metadata says. */
let fetched: string[] = [];
let documents: Record<string, object> = {};
const transport = async (input: RequestInfo | URL) => {
  const url = String(input instanceof Request ? input.url : input);
  fetched.push(url);
  const doc = documents[url];
  return doc ? new Response(JSON.stringify(doc), { headers: { "content-type": "application/json", "cache-control": "max-age=3600" } }) : new Response("not here", { status: 404 });
};
const metadata = (more: object = {}) => ({ client_id: AGENT, client_name: "Made-up Agent", redirect_uris: [BACK], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], ...more });

let made: Awaited<ReturnType<typeof madeUpAuth>>;
let gitHub = madeUpGitHub();
const realFetch = globalThis.fetch;
const kit = { agents: { jwt, mcp, cimd, fetchClientMetadataResource: transport } };
before(async () => {
  made = await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions }, ENV, kit);
});
after(async () => {
  globalThis.fetch = realFetch;
  await made.db.close();
});
beforeEach(async () => {
  for (const t of [OAUTH.refresh, OAUTH.access, OAUTH.consent, OAUTH.client, "lines_session", "lines_account", "lines_user", "lines_verification", "lines_rate_limit"]) await made.db.query(`delete from "${t}"`);
  fetched = [];
  documents = { [AGENT]: metadata() };
  gitHub = madeUpGitHub();
  globalThis.fetch = (...a) => gitHub.fetch(...a);
});
const outside = { env: ENV, auth: () => made.auth, owner: "ana", pool: () => made.pool as PeoplePool };
const routes = hostedRoutes({} as never, outside);
const route = (method: string, path: string) => routes.find((r) => r.method === method && r.path === path)?.handler ?? assert.fail(`no ${method} ${path}`);

const someone = async (login: string | null, id: number, role?: "member" | "admin") => {
  const jar = new Map<string, string>();
  const headers = (more: Record<string, string> = {}) => ({ cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), "x-forwarded-for": `203.0.113.${id}`, ...more });
  const take = (r: Response) => {
    for (const c of r.headers.getSetCookie()) jar.set(c.slice(0, c.indexOf("=")), c.slice(c.indexOf("=") + 1).split(";")[0] ?? "");
  };
  if (login) {
    Object.assign(gitHub.says, { login, id, name: login });
    const r = await signIn(new Request(`${ADDRESS}${ROUTES.in}?create`, { headers: headers({ "sec-fetch-site": "same-origin" }) }), outside);
    take(r);
    const to = new URL(r.headers.get("location")!);
    gitHub.challenge = to.searchParams.get("code_challenge")!;
    take(await callback(new Request(`${ADDRESS}${ROUTES.back}?code=good&state=${to.searchParams.get("state")}`, { headers: headers() }), outside));
    if (role) await made.db.query(`update "lines_user" set "role" = $1 where "login" = $2`, [role, login]);
  }
  const call = (method: "GET" | "POST", path: string, init: { query?: string; json?: object; form?: Record<string, string>; origin?: boolean; more?: Record<string, string> } = {}) => {
    const body = init.json ? JSON.stringify(init.json) : init.form ? new URLSearchParams(init.form).toString() : undefined;
    const type = init.json ? { "content-type": "application/json" } : init.form ? { "content-type": "application/x-www-form-urlencoded" } : {};
    return route(method, path)(new Request(`${ADDRESS}${path}${init.query ?? ""}`, { method, headers: headers({ ...type, ...(init.origin === false ? {} : { origin: ADDRESS }), ...(init.more ?? {}) }), ...(body ? { body } : {}) }));
  };
  return { call, headers };
};

const pkce = () => {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
};
const authorizeQuery = (challenge: string, clientId = AGENT) =>
  `?${new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: BACK, code_challenge: challenge, code_challenge_method: "S256", scope: "lines.ask offline_access", state: "s1", resource: RESOURCE })}`;
const AUTHORIZE = "/eve/v1/lines/auth/oauth2/authorize";
const TOKEN = "/eve/v1/lines/auth/oauth2/token";
const CONSENT = "/eve/v1/lines/auth/oauth2/consent";

/** A member connects the agent: authorize, Allow, and the code exchanged for tokens. Each step's answer, for the tests to read. */
async function connect(as: Awaited<ReturnType<typeof someone>>) {
  const { verifier, challenge } = pkce();
  const asked = await as.call("GET", AUTHORIZE, { query: authorizeQuery(challenge) });
  const toAllow = new URL(asked.headers.get("location") ?? "", ADDRESS);
  const allowed = await as.call("POST", CONSENT, { json: { accept: true, oauth_query: toAllow.search.slice(1) } });
  const allowBody = (await allowed.clone().json().catch(() => ({}))) as { url?: string; redirect_uri?: string };
  const back = new URL(allowBody.url ?? allowBody.redirect_uri ?? allowed.headers.get("location") ?? "", ADDRESS);
  const code = back.searchParams.get("code") ?? "";
  const tokens = await (await route("POST", TOKEN)(new Request(`${ADDRESS}${TOKEN}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: BACK, client_id: AGENT, code_verifier: verifier, resource: RESOURCE }) }))).json();
  return { asked, toAllow, allowed, back, tokens: tokens as { access_token?: string; refresh_token?: string; error?: string } };
}
const refresh = async (token: string) =>
  (await (await route("POST", TOKEN)(new Request(`${ADDRESS}${TOKEN}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: token, client_id: AGENT, resource: RESOURCE }) }))).json()) as { access_token?: string; refresh_token?: string; error?: string };
const verify = { verifyAccessTokenRequest, requestToResourceInput } as never;
const asking = (token: string) => new Request(RESOURCE, { method: "POST", headers: { authorization: `Bearer ${token}` } });

test("a stranger and a person who waits are sent to sign in, back to this same request, and nothing is fetched", async () => {
  const { challenge } = pkce();
  for (const as of [await someone(null, 1), await someone("eve-waits", 50)]) {
    const sent = await as.call("GET", AUTHORIZE, { query: authorizeQuery(challenge) });
    assert.equal(sent.status, 302);
    const to = new URL(sent.headers.get("location")!, ADDRESS);
    assert.equal(to.pathname, "/admin.html");
    assert.equal(to.searchParams.get("then"), `${AUTHORIZE}${authorizeQuery(challenge)}`);
  }
  assert.deepEqual(fetched, []);
});

test("a member connects an agent by its address, presses Allow, and it gets a token for this copy's /eve/v1/mcp; agentCaller knows them", async () => {
  const m = await someone("mallory", 99, "member");
  const { asked, toAllow, back, tokens } = await connect(m);
  assert.equal(asked.status, 302, await asked.clone().text());
  assert.equal(toAllow.pathname, "/admin.html");
  assert.ok(toAllow.searchParams.get("sig"), "the plugin's own signed query, for the Allow page");
  assert.equal(toAllow.searchParams.get("client_id"), AGENT);
  assert.deepEqual(fetched, [AGENT], "the metadata, fetched once, for a member who may connect");
  assert.equal(`${back.origin}${back.pathname}`, BACK);
  assert.equal(back.searchParams.get("state"), "s1");
  assert.equal(back.searchParams.get("iss"), AUTH, "the issuer comes back with the code, as the metadata says");
  assert.ok(tokens.access_token, JSON.stringify(tokens));
  assert.ok(tokens.refresh_token, JSON.stringify(tokens));
  const deps = agentCallerDeps(outside, verify)!;
  const who = await agentCaller(asking(tokens.access_token!), outside, deps);
  assert.deepEqual([who?.handle, who?.role, who?.clientId], ["mallory", "member", AGENT]);
});

test("no token is kept as it is: the access and refresh tokens an agent holds are nowhere in the database, only their hashes", async () => {
  const m = await someone("mallory", 99, "member");
  const { tokens } = await connect(m);
  const again = await refresh(tokens.refresh_token!);
  const kept = JSON.stringify([...(await made.db.query(`select * from "${OAUTH.refresh}"`)).rows, ...(await made.db.query(`select * from "${OAUTH.access}"`)).rows, ...(await made.db.query(`select * from "${OAUTH.consent}"`)).rows]);
  for (const token of [tokens.access_token, tokens.refresh_token, again.access_token, again.refresh_token]) {
    assert.ok(token && token.length > 20);
    assert.ok(!kept.includes(token!), "a token is not kept as it is");
  }
  assert.ok(((await made.db.query(`select count(*)::int as n from "${OAUTH.refresh}"`)).rows[0] as { n: number }).n >= 1, "the refresh token is kept, as a hash");
});

test("refresh works while connected; after Disconnect, the next call and the refresh are both refused", async () => {
  const m = await someone("mallory", 99, "member");
  const { tokens } = await connect(m);
  const again = await refresh(tokens.refresh_token!);
  assert.ok(again.access_token, JSON.stringify(again));
  const deps = agentCallerDeps(outside, verify)!;
  assert.ok(await agentCaller(asking(again.access_token!), outside, deps));
  const gone = await m.call("POST", AGENTS, { json: { do: "disconnect", clientId: AGENT } });
  assert.equal(gone.status, 200, await gone.clone().text());
  assert.equal(await agentCaller(asking(again.access_token!), outside, deps), null, "a token that has not expired is refused");
  const after = await refresh(again.refresh_token!);
  assert.equal(after.access_token, undefined, JSON.stringify(after));
});

test("at the token call, an unknown client causes no fetch", async () => {
  const before = fetched.length;
  const r = await route("POST", TOKEN)(new Request(`${ADDRESS}${TOKEN}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: "made-up", client_id: "https://stranger.example/client.json" }) }));
  assert.ok(r.status >= 400);
  assert.equal(fetched.length, before);
});

test("an agent whose metadata names its own key set is not fetched for it, same origin or not", async () => {
  documents[AGENT] = metadata({ token_endpoint_auth_method: "private_key_jwt", jwks_uri: "https://agent.example/jwks.json" });
  documents["https://agent.example/jwks.json"] = { keys: [] };
  const m = await someone("mallory", 99, "member");
  await connect(m);
  // At the token call, a client assertion, which is what would make the server fetch a key set, is refused before anything is fetched.
  const asserted = await route("POST", TOKEN)(new Request(`${ADDRESS}${TOKEN}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: "x", client_id: AGENT, client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer", client_assertion: "a.b.c" }) }));
  assert.equal(asserted.status, 401);
  assert.deepEqual(fetched.filter((u) => u.includes("jwks")), []);
});

test("open registration is not served, and nor is anything of the sign-in server but what an agent and a person need", () => {
  const mounted = routes.map((r) => `${r.method} ${r.path}`).filter((r) => /\/auth\/(oauth2|jwks|token|\.well-known)|well-known/.test(r));
  assert.deepEqual(mounted.sort(), [
    "GET /.well-known/oauth-authorization-server/eve/v1/lines/auth",
    "GET /eve/v1/lines/auth/jwks",
    "GET /eve/v1/lines/auth/oauth2/authorize",
    "POST /eve/v1/lines/auth/oauth2/authorize",
    "POST /eve/v1/lines/auth/oauth2/consent",
    "POST /eve/v1/lines/auth/oauth2/revoke",
    "POST /eve/v1/lines/auth/oauth2/token",
  ]);
});

test("tables.sql makes the sign-in server's tables exactly as Better Auth's own migration does, and the signing key is kept sealed", async () => {
  const shape = `select table_name, column_name, data_type, is_nullable from information_schema.columns where table_schema = 'public' and (table_name like 'lines_oauth%' or table_name = 'lines_jwks') order by 1, 2`;
  const db = new PGlite();
  await db.exec(readFileSync(new URL("./tables.sql", import.meta.url), "utf8"));
  assert.deepEqual((await db.query(shape)).rows, (await made.db.query(shape)).rows);
  await db.close();
  const m = await someone("mallory", 99, "member");
  await connect(m);
  const [key] = (await made.db.query(`select "privateKey" from "lines_jwks"`)).rows as { privateKey: string }[];
  assert.ok(key && !/"d"\s*:|PRIVATE KEY/.test(key.privateKey), "the private key is not kept as plain JSON or PEM");
});

test("a copy with no BETTER_AUTH_URL serves agents at its project's own address; a wrong address leaves agents off and never stops the rest", () => {
  const plugins = (env: Env) => (signInOptions(env, made.pool, kit as never)?.plugins ?? null) as { id?: string }[] | null;
  const base = { BETTER_AUTH_SECRET: ENV.BETTER_AUTH_SECRET, LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET, LINES_ADMINS: "ana" };
  // The Deploy button's copy: no BETTER_AUTH_URL, the project's own address on Vercel.
  const deployed = plugins({ ...base, VERCEL_PROJECT_PRODUCTION_URL: "lines-copy.example" });
  assert.ok(deployed && deployed.length >= 3, "the agents' plugins are there");
  // An address that is neither https nor this computer: no sign-in at all, as before, and nothing throws.
  assert.doesNotThrow(() => plugins({ ...base, BETTER_AUTH_URL: "http://lines.example" }));
  assert.equal(plugins({ ...base, BETTER_AUTH_URL: "http://lines.example" }), null);
  assert.doesNotThrow(() => plugins({ ...base, BETTER_AUTH_URL: "not an address" }));
  // And with no kit, people sign in as before, and no agent can.
  assert.equal((signInOptions(ENV, made.pool, {})?.plugins as unknown[]).length, 0);
});

test("a sign-in server that answers its metadata with an error, nothing, or no JSON object gives a plain 502, never its document, and never throws", async () => {
  const path = "/.well-known/oauth-authorization-server/eve/v1/lines/auth";
  const untrimmed = JSON.stringify({ issuer: AUTH, introspection_endpoint: `${AUTH}/oauth2/introspect` });
  const answers: [string, number][] = [["", 200], ["not json", 200], ["[]", 200], ["null", 200], [untrimmed, 500], [untrimmed, 404]];
  for (const [body, status] of answers) {
    const stand = { handler: async () => new Response(body, { status }), api: {} };
    const own = hostedRoutes({} as never, { ...outside, auth: () => stand as never });
    const r = await own.find((x) => x.method === "GET" && x.path === path)!.handler(new Request(`${ADDRESS}${path}`));
    assert.equal(r.status, 502, `${status} ${JSON.stringify(body)}`);
    assert.ok(!(await r.text()).includes("introspect"), "never the plugin's own document");
  }
  // One that throws is a 502 too.
  const throws = hostedRoutes({} as never, { ...outside, auth: () => ({ handler: async () => Promise.reject(new Error("down")), api: {} }) as never });
  assert.equal((await throws.find((x) => x.method === "GET" && x.path === path)!.handler(new Request(`${ADDRESS}${path}`))).status, 502);
  // No sign-in server for agents here: a plain 404, as before.
  const none = hostedRoutes({} as never, { ...outside, env: { ...ENV, BETTER_AUTH_URL: "http://lines.example" }, auth: () => made.auth });
  assert.equal((await none.find((x) => x.method === "GET" && x.path === path)!.handler(new Request(`${ADDRESS}${path}`))).status, 404);
});

test("the server's metadata is where RFC 8414 puts it for this issuer, and offers no registration", async () => {
  const r = await route("GET", "/.well-known/oauth-authorization-server/eve/v1/lines/auth")(new Request(`${ADDRESS}/.well-known/oauth-authorization-server/eve/v1/lines/auth`));
  assert.equal(r.status, 200, await r.clone().text());
  const meta = (await r.json()) as Record<string, unknown>;
  assert.equal(meta["issuer"], AUTH);
  assert.equal(meta["registration_endpoint"], undefined);
  assert.equal(meta["client_id_metadata_document_supported"], true);
  // It names only what Lines mounts: every address in it is one of the routes served.
  const mounted = new Set(routes.map((r) => r.path));
  const named = Object.entries(meta).filter(([k, v]) => typeof v === "string" && (k.endsWith("_endpoint") || k === "jwks_uri")).map(([k, v]) => [k, new URL(v as string).pathname]);
  assert.ok(named.length >= 4, JSON.stringify(named));
  // The four Claude Code used on Dec 18 are all there: authorize, token, revoke, and the key set.
  for (const k of ["authorization_endpoint", "token_endpoint", "revocation_endpoint", "jwks_uri"]) assert.equal(typeof meta[k], "string", k);
  for (const [k, path] of named) assert.ok(mounted.has(path as string), `${k}: ${path} is not served here`);
  for (const k of ["introspection_endpoint", "userinfo_endpoint", "end_session_endpoint"]) assert.equal(meta[k], undefined, k);
  // It names only the grants and ways in that work here at the token route: a code and its refresh, with no secret and no key of the
  // client's own, as Claude Code's own client metadata document declares them.
  assert.deepEqual(meta["grant_types_supported"], ["authorization_code", "refresh_token"]);
  assert.deepEqual(meta["token_endpoint_auth_methods_supported"], ["none"]);
  assert.deepEqual(meta["response_types_supported"], ["code"]);
  assert.deepEqual(meta["code_challenge_methods_supported"], ["S256"]);
  assert.equal(meta["token_endpoint_auth_signing_alg_values_supported"], undefined);
  const { revocation_endpoint_auth_methods_supported: revokeWays, revocation_endpoint_auth_signing_alg_values_supported: revokeAlgs, ...rest } = meta;
  const said = JSON.stringify(rest);
  for (const word of ["client_credentials", "client_secret_basic", "client_secret_post", "private_key_jwt"]) assert.ok(!said.includes(word), word);
  // The revoke route's lists stay as the plugin writes them, until what Claude Code does with "none" there is known.
  assert.deepEqual(revokeWays, ["client_secret_basic", "client_secret_post", "private_key_jwt"]);
  assert.ok(Array.isArray(revokeAlgs) && revokeAlgs.length > 0);
  // No client here can name a back-channel logout address: a metadata document that names one is refused, and nothing else makes a client.
  for (const k of ["backchannel_logout_supported", "backchannel_logout_session_supported"]) assert.equal(meta[k], undefined, k);
  // What it keeps, it does: DPoP (the next test), and the issuer on the way back (the connect test).
  assert.equal(meta["authorization_response_iss_parameter_supported"], true);
  assert.ok(Array.isArray(meta["dpop_signing_alg_values_supported"]));
});

test("what the metadata says is what the server does: Claude Code's way, with no secret, connects, refreshes and revokes; the rest is refused", async () => {
  const post = (path: string, form: Record<string, string>, headers: Record<string, string> = {}) =>
    route("POST", path)(new Request(`${ADDRESS}${path}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...headers }, body: new URLSearchParams(form) }));
  const REVOKE = "/eve/v1/lines/auth/oauth2/revoke";
  const m = await someone("mallory", 99, "member");
  const { tokens } = await connect(m);
  assert.ok(tokens.access_token && tokens.refresh_token, JSON.stringify(tokens));
  // client_credentials: refused, for an agent someone allowed, as for any other.
  const cc = await post(TOKEN, { grant_type: "client_credentials", client_id: AGENT, scope: "lines.ask" });
  assert.equal(cc.status, 400);
  assert.equal(((await cc.json()) as { error: string }).error, "unsupported_grant_type");
  // A secret, sent either way: refused, even with a good refresh token.
  const basic = await post(TOKEN, { grant_type: "refresh_token", refresh_token: tokens.refresh_token!, resource: RESOURCE }, { authorization: `Basic ${Buffer.from(`${encodeURIComponent(AGENT)}:a-made-up-secret`).toString("base64")}` });
  assert.equal(basic.status, 401, await basic.clone().text());
  const inBody = await post(TOKEN, { grant_type: "refresh_token", refresh_token: tokens.refresh_token!, client_id: AGENT, client_secret: "a-made-up-secret", resource: RESOURCE });
  assert.equal(((await inBody.json()) as { error?: string }).error, "invalid_client");
  // Claude Code's own refresh, with no secret, works.
  const again = await refresh(tokens.refresh_token!);
  assert.ok(again.access_token && again.refresh_token, JSON.stringify(again));
  // Another agent's address cannot revoke it, and causes no fetch: the revoke is refused, and the token still refreshes. The plugin
  // answers invalid_client, or temporarily_unavailable when its own fetch budget speaks first; either way it is refused.
  const before = fetched.length;
  const stranger = await post(REVOKE, { token: again.refresh_token!, token_type_hint: "refresh_token", client_id: "https://stranger.example/client.json" });
  assert.ok(stranger.status >= 400, String(stranger.status));
  assert.ok(["invalid_client", "temporarily_unavailable"].includes(String(((await stranger.json()) as { error?: string }).error)));
  assert.equal(fetched.length, before, "nothing fetched for a stranger's revoke");
  const third = await refresh(again.refresh_token!);
  assert.ok(third.access_token && third.refresh_token, JSON.stringify(third));
  // Its own revoke, with no secret: the refresh token is revoked, and refreshing with it then fails.
  const revoked = await post(REVOKE, { token: third.refresh_token!, token_type_hint: "refresh_token", client_id: AGENT });
  assert.equal(revoked.status, 200, await revoked.clone().text());
  assert.equal((await refresh(third.refresh_token!)).error, "invalid_grant");
});

// Dec 18, in production: an agent's sign-in showed {"redirect":true,"url":"/admin.html?..."} as text, in place of the Allow page. The
// plugin answers that JSON, not a 302, when sec-fetch-mode is "cors" or accept names application/json. Authorize always moves the
// browser now, to where the plugin chose, whatever those headers say, with prompt=consent as Claude Code sends it or without.
const ODD: [string, Record<string, string>][] = [
  ["sec-fetch-mode cors", { "sec-fetch-mode": "cors" }],
  ["accept application/json", { accept: "application/json" }],
  ["both", { "sec-fetch-mode": "cors", accept: "application/json, text/plain, */*" }],
];
const withPrompt = (query: string, prompt: boolean) => (prompt ? `${query}&prompt=consent` : query);
const movesTo = (r: Response, why: string) => {
  assert.equal(r.status, 302, `${why}: ${r.status} ${r.headers.get("content-type")}`);
  assert.equal(r.headers.get("cache-control"), "no-store", why);
  return new URL(r.headers.get("location") ?? "", ADDRESS);
};

test("authorize moves the browser to the Allow page, never answers JSON, whatever sec-fetch-mode and accept say, with prompt=consent or not", async () => {
  const m = await someone("mallory", 99, "member");
  for (const [name, more] of ODD) {
    for (const prompt of [false, true]) {
      const { challenge } = pkce();
      const r = await m.call("GET", AUTHORIZE, { query: withPrompt(authorizeQuery(challenge), prompt), more });
      const to = movesTo(r, `${name}, prompt ${prompt}`);
      assert.equal(to.origin, ADDRESS);
      assert.equal(to.pathname, "/admin.html");
      assert.equal(to.searchParams.get("client_id"), AGENT);
      assert.ok(to.searchParams.get("sig"), "the plugin's own signed query");
    }
  }
});

test("authorize, for an agent already allowed: back to the agent with a code, or to the Allow page again when it asks prompt=consent; never JSON", async () => {
  const m = await someone("mallory", 99, "member");
  assert.ok((await connect(m)).tokens.access_token, "allowed once");
  for (const [name, more] of ODD) {
    for (const prompt of [false, true]) {
      const { challenge } = pkce();
      const to = movesTo(await m.call("GET", AUTHORIZE, { query: withPrompt(authorizeQuery(challenge), prompt), more }), `${name}, prompt ${prompt}`);
      if (prompt) {
        assert.equal(`${to.origin}${to.pathname}`, `${ADDRESS}/admin.html`, `${name}: Allow again`);
        assert.ok(to.searchParams.get("sig"));
      } else {
        assert.equal(`${to.origin}${to.pathname}`, BACK, `${name}: back to the agent's own address`);
        assert.ok(to.searchParams.get("code"));
        assert.equal(to.searchParams.get("state"), "s1");
      }
    }
  }
});

test("authorize's error answers move the browser too: to the agent's address it checked, or to Lines' own refused page", async () => {
  const m = await someone("mallory", 99, "member");
  for (const [name, more] of ODD) {
    // A scope Lines does not give: back to the agent's checked redirect_uri, with the error.
    const { challenge } = pkce();
    const scoped = authorizeQuery(challenge).replace("scope=lines.ask+offline_access", "scope=lines.write");
    const back = movesTo(await m.call("GET", AUTHORIZE, { query: scoped, more }), `${name}, scope`);
    assert.equal(`${back.origin}${back.pathname}`, BACK);
    assert.equal(back.searchParams.get("error"), "invalid_scope");
    // A redirect_uri the agent never named: never there, but to Lines' own page.
    const wrong = authorizeQuery(challenge).replace(encodeURIComponent(BACK), encodeURIComponent("https://elsewhere.example/cb"));
    const refused = movesTo(await m.call("GET", AUTHORIZE, { query: wrong, more }), `${name}, redirect_uri`);
    assert.equal(refused.origin, ADDRESS);
    assert.notEqual(refused.hostname, "elsewhere.example");
    assert.ok(refused.searchParams.get("error"));
  }
});

test("POST authorize, sent as a script would send it, moves the browser the same way; a stranger's POST is refused, as before", async () => {
  const m = await someone("mallory", 99, "member");
  const { challenge } = pkce();
  const form = Object.fromEntries(new URLSearchParams(authorizeQuery(challenge).slice(1)));
  for (const [name, more] of ODD) {
    const to = movesTo(await m.call("POST", AUTHORIZE, { form, more }), `POST, ${name}`);
    assert.equal(to.pathname, "/admin.html");
    assert.ok(to.searchParams.get("sig"));
  }
  const stranger = await someone(null, 1);
  assert.equal((await stranger.call("POST", AUTHORIZE, { form, more: { "sec-fetch-mode": "cors" } })).status, 403);
  assert.deepEqual(fetched.filter((u) => u !== AGENT), []);
});

test("a sign-in server that still answers authorize with {redirect, url} as JSON: the browser is moved there, cookies kept; it was asked as a page load", async () => {
  const m = await someone("mallory", 99, "member");
  const seen: [string | null, string | null][] = [];
  const stand = {
    api: made.auth.api,
    handler: async (r: Request) => {
      if (!new URL(r.url).pathname.endsWith("/oauth2/authorize")) return made.auth.handler(r);
      seen.push([r.headers.get("sec-fetch-mode"), r.headers.get("accept")]);
      const answer = Response.json({ redirect: true, url: "/admin.html?client_id=x&sig=y" });
      answer.headers.append("set-cookie", "made-up=1; Path=/; HttpOnly");
      return answer;
    },
  };
  const own = hostedRoutes({} as never, { ...outside, auth: () => stand as never });
  const { challenge } = pkce();
  const r = await own.find((x) => x.method === "GET" && x.path === AUTHORIZE)!.handler(
    new Request(`${ADDRESS}${AUTHORIZE}${authorizeQuery(challenge)}&prompt=consent`, { headers: m.headers({ "sec-fetch-mode": "cors", accept: "application/json" }) }),
  );
  assert.deepEqual(seen, [["navigate", "text/html"]], "the plugin is asked as a page load");
  assert.equal(r.status, 302);
  assert.equal(r.headers.get("location"), "/admin.html?client_id=x&sig=y");
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.deepEqual(r.headers.getSetCookie(), ["made-up=1; Path=/; HttpOnly"]);
  // Any other JSON is passed on as it came: only {redirect: true, url} is a move.
  const other = { api: made.auth.api, handler: async (q: Request) => (new URL(q.url).pathname.endsWith("/oauth2/authorize") ? Response.json({ error: "invalid_request" }, { status: 400 }) : made.auth.handler(q)) };
  const passed = await hostedRoutes({} as never, { ...outside, auth: () => other as never }).find((x) => x.method === "GET" && x.path === AUTHORIZE)!.handler(
    new Request(`${ADDRESS}${AUTHORIZE}${authorizeQuery(challenge)}`, { headers: m.headers() }),
  );
  assert.equal(passed.status, 400);
});

/**
 * A request as the Brief's server hands one in: srvx's own kind, whose prototype is Request's but which is not the runtime's own
 * Request, so its properties are read through and it has none of Request's private state.
 */
const lookalike = (r: Request): Request => {
  const o = Object.create(Request.prototype) as Request;
  for (const k of ["url", "method", "headers", "body", "signal", "redirect", "referrer", "referrerPolicy", "mode", "credentials", "cache", "integrity", "keepalive", "duplex", "bodyUsed"])
    Object.defineProperty(o, k, { get: () => (r as unknown as Record<string, unknown>)[k] });
  for (const k of ["text", "json", "arrayBuffer", "formData", "blob", "clone"] as const) Object.defineProperty(o, k, { value: (...a: never[]) => (r[k] as (...b: never[]) => unknown).apply(r, a) });
  return o;
};

test("authorize takes the Brief's server's own kind of request, GET and POST, with the odd headers or not, and moves the browser", async () => {
  const m = await someone("mallory", 99, "member");
  const { challenge } = pkce();
  for (const more of [{}, { "sec-fetch-mode": "cors", accept: "application/json" }]) {
    const got = await route("GET", AUTHORIZE)(lookalike(new Request(`${ADDRESS}${AUTHORIZE}${authorizeQuery(challenge)}&prompt=consent`, { headers: m.headers(more) })));
    const to = movesTo(got, `GET ${JSON.stringify(more)}`);
    assert.equal(to.pathname, "/admin.html");
    assert.ok(to.searchParams.get("sig"));
    const posted = await route("POST", AUTHORIZE)(
      lookalike(new Request(`${ADDRESS}${AUTHORIZE}`, { method: "POST", headers: m.headers({ "content-type": "application/x-www-form-urlencoded", origin: ADDRESS, ...more }), body: authorizeQuery(challenge).slice(1) })),
    );
    assert.equal(movesTo(posted, `POST ${JSON.stringify(more)}`).pathname, "/admin.html");
  }
});

test("DPoP, as the metadata says: an agent that proves a key gets a token bound to it, and that token works only with a proof by that key", async () => {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const { kty, crv, x, y } = publicKey.export({ format: "jwk" }) as Record<string, string>;
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const proof = (htu: string, more: object = {}) => {
    const signed = `${part({ typ: "dpop+jwt", alg: "ES256", jwk: { kty, crv, x, y } })}.${part({ jti: randomUUID(), htm: "POST", htu, iat: Math.floor(Date.now() / 1000), ...more })}`;
    return `${signed}.${sign("sha256", Buffer.from(signed), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
  };
  const m = await someone("mallory", 99, "member");
  const { verifier, challenge } = pkce();
  const toAllow = new URL((await m.call("GET", AUTHORIZE, { query: authorizeQuery(challenge) })).headers.get("location") ?? "", ADDRESS);
  const allowed = await m.call("POST", CONSENT, { json: { accept: true, oauth_query: toAllow.search.slice(1) } });
  const allowBody = (await allowed.clone().json().catch(() => ({}))) as { url?: string; redirect_uri?: string };
  const code = new URL(allowBody.url ?? allowBody.redirect_uri ?? allowed.headers.get("location") ?? "", ADDRESS).searchParams.get("code") ?? "";
  const exchange = (dpop: string | null, form: Record<string, string>) =>
    route("POST", TOKEN)(new Request(`${ADDRESS}${TOKEN}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...(dpop ? { dpop } : {}) }, body: new URLSearchParams({ client_id: AGENT, resource: RESOURCE, ...form }) }));
  const t = (await (await exchange(proof(`${ADDRESS}${TOKEN}`), { grant_type: "authorization_code", code, redirect_uri: BACK, code_verifier: verifier })).json()) as Record<string, string>;
  assert.equal(t["token_type"], "DPoP", JSON.stringify(t));
  const bound = JSON.parse(Buffer.from(t["access_token"]!.split(".")[1]!, "base64url").toString()) as { cnf?: { jkt?: string } };
  assert.ok(bound.cnf?.jkt, "the token names the agent's key");
  const deps = agentCallerDeps(outside, verify)!;
  const ath = createHash("sha256").update(t["access_token"]!).digest("base64url");
  const as = (headers: Record<string, string>) => agentCaller(new Request(RESOURCE, { method: "POST", headers }), outside, deps);
  assert.equal((await as({ authorization: `DPoP ${t["access_token"]}`, dpop: proof(RESOURCE, { ath }) }))?.handle, "mallory");
  // Without the proof it is nothing: sent as a plain bearer token, or as DPoP with no proof.
  assert.equal(await as({ authorization: `Bearer ${t["access_token"]}` }), null);
  assert.equal(await as({ authorization: `DPoP ${t["access_token"]}` }), null);
  // Its refresh asks for the proof too.
  const unproved = (await (await exchange(null, { grant_type: "refresh_token", refresh_token: t["refresh_token"]! })).json()) as { error?: string };
  assert.equal(unproved.error, "invalid_dpop_proof");
});
