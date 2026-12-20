// What someone needs to deploy the Brief: the variables it reads, its tables, and a look at what a stranger gets.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { POSTGRES_INDEXES, POSTGRES_TABLES } from "@eve-lines/lane";

import { CHATS_TABLE } from "../agent/lib/chat.ts";
import { TRIES_TABLE } from "../agent/lib/tries.ts";

const here = (path: string) => new URL(`../${path}`, import.meta.url);
const agent = readdirSync(here("agent/"), { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".ts"))
  .map((file) => readFileSync(here(`agent/${file.replace(/\\/g, "/")}`), "utf8"))
  .join("\n");

test("tables.sql makes the tables the code uses and what makes them quick, and nothing else", () => {
  const statements = (url: URL) => readFileSync(url, "utf8").replace(/^--.*$/gm, "").split(/;\s*$/m).map((one) => one.trim()).filter(Boolean);
  // The Brief's own, then the workbench's, word for word.
  assert.deepEqual(statements(here("tables.sql")), [...POSTGRES_TABLES, TRIES_TABLE, CHATS_TABLE, ...POSTGRES_INDEXES, ...statements(new URL("../../../apps/workbench/server/tables.sql", import.meta.url))]);
});

test("the spike's way to run a tool is shut on Vercel, whatever is set there, by every method, as if no route were there", async () => {
  const spike = readFileSync(here("agent/channels/spike.ts"), "utf8");
  // POST asks first, before it reads the request, and every other method only answers that no route is there.
  assert.match(spike, /POST\(PATH, async \(request, \{ invokeTool \}\) => \{\s*if \(!spikeIsOpen\(\)\) return noSuchRoute\(request\);/);
  const others = ["GET", "HEAD", "PUT", "PATCH", "DELETE", "OPTIONS"];
  for (const method of others) assert.ok(spike.includes(`    ${method}(PATH, async (request) => noSuchRoute(request)),\n`), method);
  assert.equal([...spike.matchAll(/^\s*(\w+)\(PATH,/gm)].length, others.length + 1, "no other route on that path");

  const { noSuchRoute, spikeIsOpen } = await import(here("agent/lib/gone.ts").href);
  assert.equal(spikeIsOpen({ LINES_SPIKE: "1" }), true);
  for (const env of [{}, { LINES_SPIKE: "0" }, ...["production", "preview", "development", ""].map((VERCEL_ENV) => ({ LINES_SPIKE: "1", VERCEL_ENV }))]) assert.equal(spikeIsOpen(env), false, JSON.stringify(env));

  // Word for word what eve answered on production, Dec 16, for a route that is not there.
  const url = "https://app.example/eve/v1/spike/invoke";
  for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
    const r: Response = noSuchRoute(new Request(url, { method }));
    assert.deepEqual([r.status, r.headers.get("content-type")], [404, "application/json; charset=utf-8"], method);
    assert.equal(await r.text(), ["{", '  "error": true,', '  "status": 404,', `  "message": "Cannot find any route matching [${method}] ${url}"`, "}"].join("\n"), method);
  }
  const head: Response = noSuchRoute(new Request(url, { method: "HEAD" }));
  assert.deepEqual([head.status, await head.text()], [404, ""]);
});

test(".env.example names every variable the Brief reads, and holds no value", () => {
  const example = readFileSync(here(".env.example"), "utf8");
  const read = new Set([...agent.matchAll(/\benv(?:\(\))?(?:\.|, ")([A-Z][A-Z_]+)/g)].map((m) => m[1]!));
  // Its server, folders and all: the setup page's routes are in setup/.
  for (const file of readdirSync(new URL("../../../apps/workbench/server/", import.meta.url), { recursive: true, encoding: "utf8" }).map((f) => f.replace(/\\/g, "/")).filter((f) => /^(?:[\w-]+\/)*[\w-]+(?<!\.test)\.ts$/.test(f))) {
    for (const [, name] of readFileSync(new URL(`../../../apps/workbench/server/${file}`, import.meta.url), "utf8").matchAll(/\benv(?:\(\))?\["([A-Z][A-Z_]+)"\]/g)) read.add(name!);
  }
  for (const name of read) if (name.startsWith("VERCEL_")) read.delete(name); // Vercel sets it.
  // eve reads the signing secret itself; a server file that reads it too is the same name, not a second one.
  read.add("SLACK_SIGNING_SECRET");
  assert.deepEqual([...example.matchAll(/^([A-Z_]+)=/gm)].map((m) => m[1]!).toSorted(), [...read].toSorted());
  for (const line of example.split("\n").filter(Boolean)) assert.match(line, /^(#.*|[A-Z_]+=)$/);
});

test("after a deploy, every door is tried as a stranger's page would try it, and one left open fails", async () => {
  const { checkDeploy, DOORS, STRANGER } = await import(here("scripts/check-deploy.mjs").href);
  type Door = { path: string; method?: string; refuses: number[]; whileOn?: number[]; asServer?: boolean; bearer?: string; challenge?: (said: string | null, base: string, signsIn: boolean) => boolean; tells?: (said: any, base: string) => boolean };
  const door = (path: string, method: string) => (DOORS as Door[]).find((d) => d.path.split("?")[0] === path && (d.method ?? "POST") === method)!;
  const site = (open?: Door, how: ResponseInit = { status: 200 }) => async (url: string, init: any) => {
    const { pathname: path, search } = new URL(url);
    if (path === "/eve/v1/health") return new Response("{}", { status: 200 });
    // The one look ahead of the doors: whether an agent can sign in here.
    if (init.method === undefined) return new Response(null, { status: 404 });
    // A door is known by all it sends: the same address is tried by a page, by a server, and with a made-up key.
    const bearer = init.headers.authorization?.slice("Bearer ".length);
    const tried = (DOORS as Door[]).find((d) => d.path === path + search && (d.method ?? "POST") === init.method && (d.asServer === true) === (init.headers.origin === undefined) && d.bearer === bearer)!;
    if (tried.asServer !== true) assert.equal(init.headers.origin, STRANGER, path);
    else assert.ok(!Object.keys(init.headers).some((name) => /^(origin|sec-fetch)/.test(name)), `${path} is asked as a server asks`);
    const said = path === "/eve/v1/lines/who" ? '{"setUp":true,"ways":{"github":true,"google":false,"email":false},"handle":null}' : path === "/eve/v1/spike/invoke" ? `Cannot find any route matching [${init.method}] ${url}` : null;
    return tried === open ? new Response(null, how) : new Response(said, { status: tried.refuses[0]!, headers: tried.challenge ? { "www-authenticate": "Bearer" } : {} });
  };
  const passes = async (send: unknown) => (await checkDeploy("https://app.example", send)).every((r: any) => r.ok);
  assert.equal(await passes(site()), true);
  for (const path of ["/eve/v1/session", "/eve/v1/spike/invoke", "/eve/v1/slack"]) assert.ok(door(path, "POST"), path);
  for (const method of ["POST", "OPTIONS"]) assert.ok(door("/eve/v1/try", method), method);
  for (const method of ["GET", "POST", "OPTIONS"]) assert.ok(door("/eve/v1/spike/invoke", method), `the spike, by ${method}`);
  // The sign-in beyond GitHub: Google's way back, and a code asked for and entered, each tried as a stranger.
  assert.ok(door("/eve/v1/lines/auth/callback/google", "GET"));
  for (const part of ["code", "enter"]) assert.deepEqual(door(`/eve/v1/lines/sign-in/${part}`, "POST")?.refuses, [403], part);
  // A person's ways in, Phase K, and the App's key, C6, each tried as a stranger. The old routes to link GitHub must be gone.
  assert.deepEqual(["GET", "POST", "DELETE"].map((method) => door("/eve/v1/lines/ways", method)?.refuses), [[401], [403], [404, 405, 410]]);
  for (const part of ["link/github", "unlink/github"]) assert.deepEqual(door(`/eve/v1/lines/${part}`, "POST")?.refuses, [404, 405, 410], part);
  for (const method of ["GET", "POST"]) assert.ok(door("/eve/v1/lines/app-key", method), `the App's key, by ${method}`);
  // The setup page's routes, each refused from another site, and the code's press among them.
  for (const part of ["setup", "setup/repos"]) assert.deepEqual(door(`/eve/v1/lines/${part}`, "GET")?.refuses, [403, 404], part);
  // No list of Slack's channels, C12: the owner's claim picks the Brief's channel, so the page has no such route to try.
  assert.equal(door("/eve/v1/lines/setup/channels", "GET"), undefined);
  assert.ok(door("/eve/v1/lines/brief-today", "GET")?.refuses.includes(401), "the last Brief, refused with no sign-in");
  assert.ok((DOORS as (Door & { body?: { do?: string } })[]).some((d) => d.path === "/eve/v1/lines/setup" && d.body?.do === "code"), "the setup code");
  assert.deepEqual(door("/eve/v1/lines/setup/made", "GET")?.refuses, [401, 403, 404], "the App made by no one");
  // A visitor's /who says set up, no handle, and three yes-or-no ways, and nothing more.
  const { visitorWho } = await import(here("scripts/check-deploy.mjs").href);
  const ways = { github: true, google: false, email: false };
  assert.equal(visitorWho(JSON.stringify({ setUp: true, ways, handle: null })), true);
  assert.equal(visitorWho(JSON.stringify({ setUp: false, ways: { github: false, google: false, email: false }, handle: null })), true);
  for (const said of [{ setUp: true, handle: null }, { setUp: true, ways, handle: "made-up-admin" }, { setUp: true, ways, handle: null, admins: ["made-up-admin"] }, { setUp: true, ways: { ...ways, slack: true }, handle: null }, { setUp: true, ways: { ...ways, email: "made-up@example.com" }, handle: null }, { setUp: "yes", ways, handle: null }]) {
    assert.equal(visitorWho(JSON.stringify(said)), false, JSON.stringify(said));
  }
  assert.equal(visitorWho("not JSON"), false);
  for (const open of DOORS as Door[]) {
    assert.equal(await passes(site(open)), false, `${open.path} left open`);
    // Refused, and yet saying that page may read it. What an agent reads before it signs in, any page may.
    if (open.tells === undefined) assert.equal(await passes(site(open, { status: open.refuses[0]!, headers: { "access-control-allow-origin": "*" } })), false, `${open.path} welcomes a stranger`);
    // Refused, and yet signed in, or sent to a page of someone else's.
    assert.equal(await passes(site(open, { status: open.refuses[0]!, headers: { "set-cookie": "__Secure-lines.session_token=made-up; Path=/" } })), false, `${open.path} signs a stranger in`);
    assert.equal(await passes(site(open, { status: open.refuses[0]!, headers: { location: "https://github.com.evil.example/login" } })), false, `${open.path} sends a stranger away`);
    for (const status of open.refuses) assert.ok((status >= 400 && status < 500) || (status === 302 && open.path.startsWith("/eve/v1/lines/")) || (status === 200 && open.path === "/eve/v1/lines/who"));
  }
  // G2: the rules over MCP by every method, the sign-in server's own routes, and the workbench's list of agents.
  for (const method of ["GET", "POST", "DELETE"]) assert.deepEqual(door("/eve/v1/mcp", method)?.refuses, [401, 403], method);
  for (const method of ["GET", "POST"]) assert.ok(door("/eve/v1/lines/auth/oauth2/authorize", method) && door("/eve/v1/lines/agents", method), method);
  for (const part of ["token", "consent", "revoke"]) assert.ok(!door(`/eve/v1/lines/auth/oauth2/${part}`, "POST").refuses.includes(200), part);
  // Phase J: the address for a key, by a page and by a server, with none, with a made-up one, and with one in the address.
  const { KEY_MCP_PATH } = await import("../../../apps/workbench/server/agent-access.ts");
  const { KEY_ROUTES_OFF, KEY_SHAPE } = await import("../../../apps/workbench/server/agent-plugins.ts");
  const keyed = (DOORS as Door[]).filter((d) => d.path.split("?")[0] === KEY_MCP_PATH);
  for (const method of ["GET", "POST", "DELETE"]) for (const asServer of [true, undefined]) assert.ok(keyed.some((d) => d.method === method && d.asServer === asServer), `${method}, ${asServer ? "a server" : "a page"}`);
  assert.deepEqual(keyed.filter((d) => d.asServer).map((d) => d.refuses), Array(7).fill([401]), "a page's 403 comes before any key is looked for, so a server must get the 401");
  assert.deepEqual(keyed.flatMap((d) => d.bearer ?? []).map((k) => KEY_SHAPE.test(k)), [false, true], "one is looked for in the database, and one is not");
  for (const path of KEY_ROUTES_OFF) for (const method of ["GET", "POST"]) assert.deepEqual(door(`/eve/v1/lines/auth${path}`, method)?.refuses, [404], path);
  for (const name of ["oauth-protected-resource", "oauth-authorization-server", "openid-configuration"]) for (const path of [`/.well-known/${name}`, `/.well-known/${name}${KEY_MCP_PATH}`, `${KEY_MCP_PATH}/.well-known/${name}`]) assert.deepEqual(door(path, "GET")?.refuses, [404], path);
  // A 401 that offers a sign-in there fails, and so does one at /eve/v1/mcp that sends an agent anywhere but here.
  const [offer, none] = ["https://app.example", "https://evil.example"].map((at) => `Bearer resource_metadata="${at}/.well-known/oauth-protected-resource/eve/v1/mcp", scope="lines.ask"`);
  for (const d of (DOORS as Door[]).filter((one) => one.challenge)) {
    const rules = d.path === "/eve/v1/mcp";
    assert.equal(await passes(site(d, { status: 401, headers: { "www-authenticate": offer! } })), false, `${d.path}, where no one can sign in`);
    assert.equal(d.challenge!(d.bearer && rules ? offer!.replace("Bearer ", 'Bearer error="invalid_token", ') : offer!, "https://app.example", true), rules, d.path);
    assert.equal(d.challenge!(none!, "https://app.example", true), false, d.path);
    assert.equal(d.challenge!("Bearer", "https://app.example", true), !rules, d.path);
  }
  // What an agent reads before it can sign in says only what is public, whoever may read it.
  const BASE = "https://app.example";
  const said = async (path: string, body: unknown) => (await checkDeploy(BASE, async (url: string, init: any) => (new URL(url).pathname === path && init.method !== undefined ? Response.json(body, { headers: { "access-control-allow-origin": "*" } }) : site()(url, init)))).every((r: any) => r.ok);
  const server = { issuer: `${BASE}/eve/v1/lines/auth`, token_endpoint: `${BASE}/eve/v1/lines/auth/oauth2/token`, jwks_uri: `${BASE}/eve/v1/lines/auth/jwks`, client_id_metadata_document_supported: true };
  const key = { kty: "OKP", crv: "Ed25519", x: "made-up", kid: "1" };
  const rulesAt = { resource: `${BASE}/eve/v1/mcp`, authorization_servers: [server.issuer], scopes_supported: ["lines.ask"] };
  for (const [path, good, ...bad] of [
    ["/eve/v1/lines/auth/jwks", { keys: [key] }, { keys: [{ ...key, d: "made-up" }] }, { keys: [{ kty: "oct", k: "made-up" }] }, {}],
    ["/.well-known/oauth-authorization-server/eve/v1/lines/auth", server, { ...server, registration_endpoint: `${BASE}/register` }, { ...server, token_endpoint: "https://evil.example/token" }, {}],
    ["/.well-known/oauth-protected-resource/eve/v1/mcp", rulesAt, { ...rulesAt, authorization_servers: ["https://evil.example"] }, { ...rulesAt, resource: "https://evil.example/eve/v1/mcp" }, { ...rulesAt, also: `${BASE}/eve/v1/mcp-key` }, {}],
  ] as const) {
    assert.equal(await said(path, good), true, path);
    for (const one of bad) assert.equal(await said(path, one), false, `${path} ${JSON.stringify(one)}`);
  }
  // The Try box spends its admin's own key on every visitor. Where it was not turned on, one that is on fails.
  const on = async (url: string, init: any) => (new URL(url).pathname === "/eve/v1/try" ? new Response(null, { status: 403 }) : site()(url, init));
  const checked = async (send: unknown, how?: object) => (await checkDeploy("https://app.example", send, how)).filter((r: any) => !r.ok).map((r: any) => r.name);
  assert.deepEqual(await checked(on, { tryOn: true }), []);
  assert.equal((await checked(on)).length, 2, "on, and no one said so");
  assert.equal((await checked(site(), { tryOn: true })).length, 2, "said to be on, and off");
  const named = site();
  assert.equal(await passes(async (url: string, init: any) => (url.endsWith("/who") ? Response.json({ setUp: true, handle: "made-up-person" }) : named(url, init))), false, "a stranger is told they are someone");
  assert.equal(await passes(async () => new Response("", { status: 404 })), false, "a site that is not up passes nothing");
});
