// The two guards behind the first ones, each reached by itself: the signing keys that could not be read, and a person who is gone while
// an Allow still stands. A file of its own, since the token check keeps its keys for the life of the process.
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { test } from "node:test";

import { requestToResourceInput, verifyAccessTokenRequest } from "better-auth/oauth2";

import { readSignIn } from "./agent-access.ts";
import { callerAt } from "./agent-caller.ts";

const env = { BETTER_AUTH_URL: "https://lines.example", LINES_ADMINS: "ana:7" };
const at = readSignIn(env)!;
const key = generateKeyPairSync("ed25519");
const jwk = { ...key.publicKey.export({ format: "jwk" }), kid: "k1", alg: "EdDSA", use: "sig" };
const part = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const signing = `${part({ alg: "EdDSA", kid: "k1", typ: "at+jwt" })}.${part({ iss: at.issuer, aud: at.resource, sub: "someone", azp: "https://app.example/a.json", scope: "lines.read", iat: now, exp: now + 3600 })}`;
const request = () => new Request(`${at.resource}/rules`, { headers: { authorization: `Bearer ${signing}.${sign(null, Buffer.from(signing), key.privateKey).toString("base64url")}` } });
const verify = { verifyAccessTokenRequest, requestToResourceInput } as never;

test("keys that could not be read say unread, and never that the access ended", async () => {
  const got = await callerAt("read", request(), { env }, { verify, pool: () => assert.fail("no one is looked up"), jwks: async () => Promise.reject(new Error("no database")) });
  assert.equal(got, "unread");
});

test("a person who is gone is let in to nothing, though an Allow of theirs were still there", async () => {
  const rows: unknown[] = [];
  const pool = () => ({ query: async () => ({ rows }) }) as never;
  const deps = { verify, pool, jwks: async () => ({ keys: [jwk] }), allowed: async () => true };
  // The check may read the keys again only after a while, so it is asked until it has.
  let got = await callerAt("read", request(), { env }, deps);
  for (let i = 0; i < 60 && got === "unread"; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    got = await callerAt("read", request(), { env }, deps);
  }
  assert.equal(got, "ended");
  rows.push({ id: "someone", login: "someone", githubId: "9", name: "Some One", email: "9@users.noreply.github.com", emailVerified: true, role: "member", accounts: [] });
  assert.equal((await callerAt("read", request(), { env }, deps) as { role?: string }).role, "member", "the same token, with the person there");
});
