// What a caller hears where Lines could not look: "unread", and never that their access ended, since an application throws a sign-in away
// at that. And the other way round: nothing a stranger sends is "unread" while the database answers. By Better Auth's own token check, at
// both addresses, and by the read address's own answer.
//
// The check keeps its keys for the life of the process, so these are a file of their own, and go in the order they stand in.
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, type KeyPairKeyObjectResult as Key, randomUUID, sign } from "node:crypto";
import { test } from "node:test";

import { requestToResourceInput, verifyAccessTokenRequest } from "better-auth/oauth2";

import { agentSignIn, type Kind, readSignIn } from "./agent-access.ts";
import { type CallerDeps, callerAt } from "./agent-caller.ts";
import { READ, readRoutes } from "./read-routes.ts";

const env = { BETTER_AUTH_URL: "https://lines.example", LINES_ADMINS: "ana:7" };
const at = { ask: agentSignIn(env)!, read: readSignIn(env)! };
const verify = { verifyAccessTokenRequest, requestToResourceInput } as never;

const [first, second, newer, another] = [0, 1, 2, 3].map(() => generateKeyPairSync("ed25519")) as [Key, Key, Key, Key];
const jwk = (k: Key, kid: string) => ({ ...k.publicKey.export({ format: "jwk" }), kid, alg: "EdDSA", use: "sig" });
/** Two, as where two copies each made one before either had seen the other's. */
const TWO = { keys: [jwk(first, "k1"), jwk(second, "k2")] };

const part = (v: unknown) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
const signed = (header: object, claims: object, by: Key) => {
  const said = `${part(header)}.${part(claims)}`;
  return `${said}.${sign(null, Buffer.from(said), by.privateKey).toString("base64url")}`;
};
/** An access token as Lines' sign-in server makes one, or with one thing changed. */
const token = (kind: Kind, claims: object = {}, by = first, header: object = {}) => {
  const now = Math.floor(Date.now() / 1000);
  return signed({ alg: "EdDSA", kid: "k1", typ: "at+jwt", ...header }, { iss: at[kind].issuer, aud: at[kind].resource, sub: "someone", azp: "https://app.example/a.json", scope: at[kind].scopes[0], iat: now, exp: now + 3600, ...claims }, by);
};
const sent = (kind: Kind, headers: Record<string, string>) => new Request(kind === "ask" ? at.ask.resource : `https://lines.example${READ.rules}`, { method: kind === "ask" ? "POST" : "GET", headers });
const bearer = (t: string) => ({ authorization: `Bearer ${t}` });

const SOMEONE = { id: "someone", login: "someone", githubId: "9", name: "Some One", email: "9@users.noreply.github.com", emailVerified: true, role: "member", accounts: [] };
let person: object[] = [SOMEONE];
const pool = () => ({ query: async (sql: string) => ({ rows: sql.includes("lines_oauth_consent") ? [{ scopes: ["lines.read"] }] : person }) }) as never;

type Jwks = CallerDeps["jwks"];
/** The one word, or their role where they are let in. */
const says = async (kind: Kind, headers: Record<string, string>, jwks: Jwks) => {
  const who = await callerAt(kind, sent(kind, headers), { env }, { verify, pool, jwks, allowed: async () => true });
  return typeof who === "string" ? who : who.role;
};
/** The same at the read address, through its own route: its status, and its one word. */
const reads = async (headers: Record<string, string>, jwks: Jwks) => {
  const outside = { env, auth: () => ({ api: { getJwks: jwks } }) as never };
  const route = readRoutes({ verify, build: () => ({ ruleFiles: [], briefRules: [], briefLines: { lines: [] } }) }, pool, outside).find((r) => r.path === READ.rules)!;
  const r = await route.handler(sent("read", headers));
  return `${r.status} ${((await r.json()) as { refused?: string }).refused ?? ""}`.trim();
};
/** A read of the keys that goes on until it is told to fail. */
const goingOn = () => {
  let fail = (_: unknown) => {};
  const read = new Promise<never>((_, no) => (fail = no));
  return { jwks: () => read, fail };
};
/** Every call under way has gone as far as it can without a timer. */
const settled = () => new Promise((r) => setImmediate(r));

test("keys whose read fails after the check has stopped waiting for them say unread: it waits 5 seconds, and the pool 10", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() });
  const { jwks, fail } = goingOn();
  const all = Promise.all([says("ask", bearer(token("ask")), jwks), says("read", bearer(token("read")), jwks), reads(bearer(token("read")), jwks)]);
  await settled();
  t.mock.timers.tick(5_000);
  const got = await all;
  t.mock.timers.tick(5_000);
  fail(new Error("timeout exceeded when trying to connect"));
  await settled();
  assert.deepEqual(got, ["unread", "unread", "503 unread"]);
});

test("two calls at once share one read of the keys, and where it fails each of them says unread", async () => {
  const { jwks, fail } = goingOn();
  let asked = 0;
  const counted: Jwks = () => ((asked += 1), jwks());
  const all = Promise.all([says("ask", bearer(token("ask")), counted), says("ask", bearer(token("ask")), counted), says("read", bearer(token("read")), counted), reads(bearer(token("read")), counted)]);
  await settled();
  fail(Object.assign(new Error("connect ECONNREFUSED 192.0.2.1:5432"), { code: "ECONNREFUSED" }));
  assert.deepEqual(await all, ["unread", "unread", "unread", "503 unread"]);
  assert.equal(asked, 1);
});

test("keys that could not be read say unread, whatever was thrown, and never that the access ended", async () => {
  // The last is as Better Auth's own no looks. From a read of the keys it is none.
  for (const error of [new Error("no database"), new TypeError("a fault of ours"), Object.assign(new Error("not found"), { name: "APIError", status: "NOT_FOUND", statusCode: 404 })])
    for (const kind of ["ask", "read"] as const) assert.equal(await says(kind, bearer(token(kind)), async () => Promise.reject(error)), "unread", `${kind}: ${error.message}`);
  // And a check that says of itself that it failed has not said no.
  const failed = { requestToResourceInput, verifyAccessTokenRequest: async () => Promise.reject(Object.assign(new Error("introspection failed"), { name: "APIError", status: "INTERNAL_SERVER_ERROR", statusCode: 500 })) } as never;
  assert.equal(await callerAt("ask", sent("ask", bearer(token("ask"))), { env }, { verify: failed, pool, jwks: async () => TWO }), "unread");
});

test("a person who is gone is let in to nothing, though an Allow of theirs were still there", async () => {
  person = [];
  assert.equal(await says("read", bearer(token("read")), async () => TWO), "ended", "and the keys are read at once, though the last read of them failed");
  person = [SOMEONE];
  assert.equal(await says("read", bearer(token("read")), async () => TWO), "member", "the same, with the person there");
});

test("nothing a stranger sends is unread while the database answers", async () => {
  const dpop = generateKeyPairSync("ed25519");
  const { crv, kty, x } = dpop.publicKey.export({ format: "jwk" });
  const jkt = createHash("sha256").update(JSON.stringify({ crv, kty, x })).digest("base64url");
  for (const kind of ["ask", "read"] as const) {
    const good = token(kind);
    const bound = token(kind, { cnf: { jkt } });
    const proof = signed({ alg: "EdDSA", typ: "dpop+jwt", jwk: { crv, kty, x } }, { jti: randomUUID(), htm: "PUT", htu: at[kind].resource, iat: Math.floor(Date.now() / 1000) }, dpop);
    const [head, body, seal] = good.split(".") as [string, string, string];
    const strange: Record<string, Record<string, string>> = {
      "no header": {},
      "an empty one": { authorization: "" },
      Basic: { authorization: `Basic ${good}` },
      "Bearer alone": { authorization: "Bearer" },
      "the token alone": { authorization: good },
      junk: bearer("junk"),
      "one part": bearer(head),
      "two parts": bearer(`${head}.${body}`),
      "three parts of junk": bearer("a.b.c"),
      "three empty parts": bearer(".."),
      "three parts, the first no object": bearer(`${part("[]")}.${body}.${seal}`),
      "a body that is no JSON": bearer(`${head}.${part("{")}.${seal}`),
      "a very long one": bearer("x".repeat(1_000_000)),
      "a very long one in three parts": bearer(`${part({ alg: "EdDSA", kid: "k".repeat(500_000) })}.${"y".repeat(500_000)}.${seal}`),
      "a head nested very deep": bearer(`${part(`${"[".repeat(100_000)}${"]".repeat(100_000)}`)}.${body}.${seal}`),
      "no signature": bearer(`${head}.${body}.`),
      "a signature by another key": bearer(token(kind, {}, another)),
      "no alg": bearer(`${part({ kid: "k1" })}.${body}.${seal}`),
      "alg none": bearer(`${part({ alg: "none", kid: "k1" })}.${body}.`),
      "an alg with a shared secret": bearer(`${part({ alg: "HS256", kid: "k1" })}.${body}.${seal}`),
      "an alg of another kind of key": bearer(`${part({ alg: "RS256", kid: "k1" })}.${body}.${seal}`),
      "a crit it does not know": bearer(token(kind, {}, first, { crit: ["odd"], odd: 1 })),
      "a kid it does not know": bearer(token(kind, {}, another, { kid: "k9" })),
      "the same again, at once": bearer(token(kind, {}, another, { kid: "k9" })),
      "a kid that is no text": bearer(token(kind, {}, another, { kid: 5 })),
      "no kid, where Lines has two keys": bearer(token(kind, {}, another, { kid: undefined })),
      "expired": bearer(token(kind, { exp: Math.floor(Date.now() / 1000) - 60 })),
      "an exp that is no number": bearer(token(kind, { exp: "soon" })),
      "for another address": bearer(token(kind, { aud: "https://lines.example/elsewhere" })),
      "from another Lines": bearer(token(kind, { iss: "https://another-copy.example/eve/v1/lines/auth" })),
      "with no scope": bearer(token(kind, { scope: undefined })),
      "with a scope that is no text": bearer(token(kind, { scope: 7 })),
      "for no one": bearer(token(kind, { sub: undefined })),
      "DPoP, and a token bound to no key": { authorization: `DPoP ${good}` },
      "DPoP without its proof": { authorization: `DPoP ${bound}` },
      "a bound token as a plain one": bearer(bound),
      "DPoP with junk for a proof": { authorization: `DPoP ${bound}`, dpop: "junk" },
      "DPoP with three parts of junk": { authorization: `DPoP ${bound}`, dpop: "a.b.c" },
      "DPoP with a key that is none": { authorization: `DPoP ${bound}`, dpop: `${part({ alg: "EdDSA", typ: "dpop+jwt", jwk: { kty: "OKP", crv: "Ed25519", x: "!" } })}.${body}.${seal}` },
      "DPoP with a proof of something else": { authorization: `DPoP ${bound}`, dpop: proof },
    };
    for (const [what, headers] of Object.entries(strange)) {
      assert.equal(await says(kind, headers, async () => TWO), "ended", `${kind}: ${what}`);
      if (kind === "read") assert.equal(await reads(headers, async () => TWO), "401 ended", what);
    }
    assert.equal(await says(kind, bearer(good), async () => TWO), "member", "and a good one is let in");
  }
  assert.equal(await reads(bearer(token("read")), async () => TWO), "200");
});

test("in the 30 seconds after a failed read the check asks no one, and that is unread too, for a token whose key it has not seen", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  assert.equal(await says("ask", bearer(token("ask")), async () => TWO), "member");
  // Past the 5 minutes that keys are kept for, with a key made since, and a database that is silent once.
  t.mock.timers.tick(5 * 60_000 + 1_000);
  const since = (kind: Kind) => bearer(token(kind, {}, newer, { kid: "k3" }));
  assert.equal(await says("ask", since("ask"), async () => Promise.reject(new Error("no database"))), "unread");
  t.mock.timers.tick(10_000);
  let asked = 0;
  const THREE: Jwks = async () => ((asked += 1), { keys: [...TWO.keys, jwk(newer, "k3")] });
  assert.deepEqual([await says("ask", since("ask"), THREE), await says("read", since("read"), THREE), await reads(since("read"), THREE)], ["unread", "unread", "503 unread"]);
  assert.equal(await says("ask", bearer(token("ask")), THREE), "member", "one whose key it has seen is let in all the while");
  assert.equal(asked, 0, "though the database answers again");
  t.mock.timers.tick(21_000);
  assert.deepEqual([await says("ask", since("ask"), THREE), await reads(since("read"), THREE), asked], ["member", "200", 1]);
});
