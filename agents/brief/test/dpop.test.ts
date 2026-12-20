// The sign-in document says Lines takes DPoP, RFC 9449: an access token bound to the agent's own key, good only with a fresh
// proof by that key, of this method, at this address. The proof is checked against the request, so it works only if eve's MCP
// channel hands the check the request as it came. This is eve's real channel, the workbench's real agentCaller and Better Auth's
// own check, put together as agent/channels/mcp.ts does. Only the keys and the two rows read are made up.
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, type KeyObject, randomUUID, sign } from "node:crypto";
import { test } from "node:test";

import { requestToResourceInput, verifyAccessTokenRequest } from "better-auth/oauth2";
import { oauthResource } from "eve/channels/auth";
import { mcpChannel } from "eve/channels/mcp";

import "./agent-imports.ts";

import { agentSignIn } from "../../../apps/workbench/server/agent-access.ts";
import { agentCaller, type CallerDeps } from "../../../apps/workbench/server/agent-caller.ts";

const { agentAuth, whereToSignIn } = await import("../agent/lib/mcp.ts");
const { withFreshAsk } = await import("../agent/lib/ask-rules.ts");

const env = { BETTER_AUTH_URL: "https://lines.example" };
const at = agentSignIn(env)!;
const CLIENT = "https://client.example/agent.json";

const key = () => {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const { crv, kty, x, y } = publicKey.export({ format: "jwk" });
  return { privateKey, jwk: { crv, kty, x, y } };
};
const now = () => Math.floor(Date.now() / 1000);
const jwt = (by: KeyObject, header: object, claims: object) => {
  const said = [{ alg: "ES256", ...header }, claims].map((part) => Buffer.from(JSON.stringify(part)).toString("base64url")).join(".");
  return `${said}.${sign("sha256", Buffer.from(said), { key: by, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
};
const hash = (text: string) => createHash("sha256").update(text).digest("base64url");

const server = key();
const agent = key();
/** An access token as Lines' sign-in server makes one, bound to a key's thumbprint, RFC 7638, or to none. */
const token = (bound?: ReturnType<typeof key>) =>
  jwt(server.privateKey, { kid: "made-up" }, { iss: at.issuer, aud: at.resource, sub: "u1", azp: CLIENT, scope: "lines.ask offline_access", iat: now(), exp: now() + 600, ...(bound ? { cnf: { jkt: hash(JSON.stringify(bound.jwk)) } } : {}) });
const proof = (of: string, { by = agent, htm = "POST", htu = at.resource } = {}) => jwt(by.privateKey, { typ: "dpop+jwt", jwk: by.jwk }, { jti: randomUUID(), htm, htu, iat: now(), ath: hash(of) });

const deps: CallerDeps = {
  verify: { verifyAccessTokenRequest, requestToResourceInput } as never,
  jwks: async () => ({ keys: [{ ...server.jwk, kid: "made-up", alg: "ES256", use: "sig" }] }),
  allowed: async (userId, clientId) => userId === "u1" && clientId === CLIENT,
  pool: () => ({ query: async () => ({ rows: [{ id: "u1", login: "made-up-member", githubId: "7", name: "Someone", email: null, role: "member", accounts: [] }] }) }) as never,
};
/** Each request as the check was handed it. */
const handed: Request[] = [];
const check = agentAuth(async (request) => {
  handed.push(request);
  return await agentCaller(request, { env }, deps);
});
const channel = mcpChannel({ auth: whereToSignIn(check, at, oauthResource), agent: false, tools: true });
const post = withFreshAsk(channel.routes, [], { now: async () => new Map() }).find((r) => r.method === "POST" && r.path === "/eve/v1/mcp")!;

/** Asks eve's channel for the tool list, and says the status, the tools, and how often they were read. */
async function list(headers: Record<string, string>) {
  let described = 0;
  const args = { describe: async () => ((described += 1), { name: "Lines", skills: [], tools: [{ approval: true, name: "ask", description: "ask", inputSchema: { type: "object", properties: {} } }] }), invokeTool: async () => assert.fail("nothing is run"), waitUntil: () => {}, requestIp: null, params: {} };
  const hidden = { channelName: "mcp", sessionCreator: () => assert.fail("no session starts"), agentInfoRouteResponse: async () => Response.json({ agent: { name: "Lines" } }) };
  for (const [name, value] of Object.entries(hidden)) Object.defineProperty(args, Symbol.for(`eve.route.${name}`), { value, enumerable: false });
  const request = new Request(at.resource, { method: "POST", headers: { host: "lines.example", "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-11-25", ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) });
  const response = await (post.handler as (r: Request, a: unknown) => Promise<Response>)(request, args);
  const text = await response.text();
  const tools = response.status === 200 ? (JSON.parse(/\{.*\}/s.exec(text)![0]) as { result: { tools: { name: string }[] } }).result.tools.map((t) => t.name) : [];
  return { status: response.status, tools, described };
}
const LISTED = { status: 200, tools: ["ask"], described: 1 };
const REFUSED = { status: 401, tools: [], described: 0 };

test("a token bound to the agent's key, with its proof, gets the list, and eve hands the check the headers, method and address as they came", async () => {
  const bound = token(agent);
  const dpop = proof(bound);
  handed.length = 0;
  assert.deepEqual(await list({ authorization: `DPoP ${bound}`, dpop }), LISTED);
  assert.equal(handed.length, 1, "checked once a call: a proof is good for one");
  const [got] = handed;
  assert.deepEqual([got!.headers.get("authorization"), got!.headers.get("dpop"), got!.method, got!.url], [`DPoP ${bound}`, dpop, "POST", at.resource]);
  // The next call, with a proof of its own, is let in too. The first proof again is not.
  assert.deepEqual(await list({ authorization: `DPoP ${bound}`, dpop: proof(bound) }), LISTED);
  assert.deepEqual(await list({ authorization: `DPoP ${bound}`, dpop }), REFUSED, "a proof used twice");
});

test("the same token with no proof, or with one that is not for this call by this key, gets 401 and no list", async () => {
  const bound = token(agent);
  for (const [what, headers] of Object.entries<Record<string, string>>({
    "no proof": { authorization: `DPoP ${bound}` },
    "as a plain bearer token": { authorization: `Bearer ${bound}` },
    "as a plain bearer token, with the proof": { authorization: `Bearer ${bound}`, dpop: proof(bound) },
    "another key's proof": { authorization: `DPoP ${bound}`, dpop: proof(bound, { by: key() }) },
    "a proof of another method": { authorization: `DPoP ${bound}`, dpop: proof(bound, { htm: "GET" }) },
    "a proof for another address": { authorization: `DPoP ${bound}`, dpop: proof(bound, { htu: "https://other.example/eve/v1/mcp" }) },
    "a proof for another token": { authorization: `DPoP ${bound}`, dpop: proof(`${bound}x`) },
  })) assert.deepEqual(await list(headers), REFUSED, what);
});

test("a token bound to no key is let in as it was, the way Claude Code signs in", async () => {
  assert.deepEqual(await list({ authorization: `Bearer ${token()}` }), LISTED);
});
