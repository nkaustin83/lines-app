// Who an agent's call is from, G2 redone: a token signed by this copy, for this copy's /eve/v1/mcp, from a person who may connect and
// whose Allow for that agent stands, read fresh on every call. Disconnect, a person taken off, and one set back to waiting each end it
// on the next call, with a token that has not expired. The keys and tokens are made here; every name is made up.
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { requestToResourceInput, verifyAccessTokenRequest } from "better-auth/oauth2";

import { AGENT_ROLES, agentSignIn, mayConnect } from "./agent-access.ts";
import { agentCaller, CONSENT_TABLE } from "./agent-caller.ts";
import type { PeoplePool } from "./people.ts";

const HERE = "https://lines.example";
const ELSEWHERE = "https://another-copy.example";
const env = (address = HERE) => ({ BETTER_AUTH_URL: address, LINES_ADMINS: "ana:7,bo:8" });
const at = agentSignIn(env())!;

const key = generateKeyPairSync("ed25519");
const other = generateKeyPairSync("ed25519");
const jwkOf = (k: typeof key, kid: string) => ({ ...k.publicKey.export({ format: "jwk" }), kid, alg: "EdDSA", use: "sig" });
const JWKS = { keys: [jwkOf(key, "k1")] };
const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
/** An access token as the sign-in server makes one, or with one thing changed. */
function token(claims: Record<string, unknown> = {}, by: typeof key = key, kid = "k1"): string {
  const now = Math.floor(Date.now() / 1000);
  const body = { iss: at.issuer, aud: at.resource, sub: "user-mallory", azp: "https://agent.example/client.json", scope: "lines.ask", iat: now, exp: now + 3600, ...claims };
  const signing = `${b64({ alg: "EdDSA", kid, typ: "at+jwt" })}.${b64(body)}`;
  return `${signing}.${sign(null, Buffer.from(signing), by.privateKey).toString("base64url")}`;
}
const ask = (bearer?: string) => new Request(`${HERE}/eve/v1/mcp`, { method: "POST", headers: bearer ? { authorization: `Bearer ${bearer}` } : {} });

let db: PGlite;
const pool = () => db as unknown as PeoplePool;
const verify = { verifyAccessTokenRequest, requestToResourceInput } as never;
const deps = () => ({ pool, jwks: async () => JWKS, verify });
before(async () => {
  db = new PGlite();
  await db.exec(`create table "lines_user" ("id" text primary key, "name" text not null, "email" text not null, "emailVerified" boolean not null default true, "login" text, "githubId" text, "role" text);
    alter table "lines_user" add column if not exists "createdAt" timestamptz not null default now();
    create table "lines_account" ("id" text primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "lines_user" ("id") on delete cascade, "createdAt" timestamptz not null default now());
    create table "${CONSENT_TABLE}" ("id" text primary key, "userId" text not null references "lines_user" ("id") on delete cascade, "clientId" text not null);`);
});
after(async () => db.close());
beforeEach(async () => {
  await db.exec(`delete from "${CONSENT_TABLE}"; delete from "lines_user";`);
  await db.query(`insert into "lines_user" ("id", "name", "email", "login", "githubId", "role") values ('user-mallory', 'Mallory', '99@users.noreply.github.com', 'mallory', '99', 'member')`);
  await db.query(`insert into "${CONSENT_TABLE}" values ('c1', 'user-mallory', 'https://agent.example/client.json')`);
});

test("who may connect is one line: the owner, admins and members, never one who waits", () => {
  assert.deepEqual(AGENT_ROLES, ["owner", "admin", "member"]);
  for (const role of ["owner", "admin", "member"]) assert.equal(mayConnect(role), true);
  for (const role of ["waiting", "", null, undefined, "stranger"]) assert.equal(mayConnect(role), false);
});

test("the sign-in server and the resource are this copy's own, from its address alone", () => {
  assert.deepEqual(agentSignIn(env()), { issuer: `${HERE}/eve/v1/lines/auth`, resource: `${HERE}/eve/v1/mcp`, scopes: ["lines.ask"] });
  assert.deepEqual(agentSignIn(env(`${HERE}/some/path/`))?.resource, `${HERE}/eve/v1/mcp`);
  assert.equal(agentSignIn({}), null);
  assert.equal(agentSignIn({ BETTER_AUTH_URL: "not an address" }), null);
  // A copy made by the Deploy button sets no BETTER_AUTH_URL: the project's own address, as sign-in reads it.
  assert.deepEqual(agentSignIn({ VERCEL_PROJECT_PRODUCTION_URL: "lines-copy.example" })?.resource, "https://lines-copy.example/eve/v1/mcp");
  // Neither https nor this computer: no sign-in server, as sign-in has none there.
  assert.equal(agentSignIn({ BETTER_AUTH_URL: "http://lines.example" }), null);
  assert.deepEqual(agentSignIn({ BETTER_AUTH_URL: "http://127.0.0.1:3000" })?.issuer, "http://127.0.0.1:3000/eve/v1/lines/auth");
});

test("a good token from a member whose Allow stands is that member, their role, and the agent", async () => {
  assert.deepEqual(await agentCaller(ask(token()), { env: env() }, deps()), { userId: "user-mallory", handle: "mallory", role: "member", clientId: "https://agent.example/client.json" });
});

test("Disconnect ends it on the next call, with a token that has not expired", async () => {
  const good = token();
  assert.ok(await agentCaller(ask(good), { env: env() }, deps()));
  await db.query(`delete from "${CONSENT_TABLE}" where "clientId" = $1`, ["https://agent.example/client.json"]);
  assert.equal(await agentCaller(ask(good), { env: env() }, deps()), null);
});

test("another agent's Allow is not this one's: each agent is its own connection", async () => {
  assert.equal(await agentCaller(ask(token({ azp: "https://other-agent.example/client.json" })), { env: env() }, deps()), null);
});

test("a person taken off is out on the next call: their row and their Allows go together", async () => {
  const good = token();
  await db.query(`delete from "lines_user" where "id" = 'user-mallory'`);
  assert.equal(await agentCaller(ask(good), { env: env() }, deps()), null);
  assert.deepEqual((await db.query(`select * from "${CONSENT_TABLE}"`)).rows, []);
});

test("a person set back to waiting is out on the next call", async () => {
  const good = token();
  await db.query(`update "lines_user" set "role" = null where "id" = 'user-mallory'`);
  assert.equal(await agentCaller(ask(good), { env: env() }, deps()), null);
});

test("an admin by the list and the owner may connect too, read as the server reads roles", async () => {
  await db.query(`insert into "lines_user" ("id", "name", "email", "login", "githubId", "role") values ('user-bo', 'Bo', '8@users.noreply.github.com', 'bo', '8', null)`);
  await db.query(`insert into "${CONSENT_TABLE}" values ('c2', 'user-bo', 'https://agent.example/client.json')`);
  assert.equal((await agentCaller(ask(token({ sub: "user-bo" })), { env: env() }, deps()))?.role, "admin");
});

test("an admin whom LINES_ADMINS names by email alone may connect, once they proved the address; one who did not is refused", async () => {
  const byEmail = { env: { ...env(), LINES_ADMINS: "ana:7,cy@example.com" } };
  await db.query(`insert into "lines_user" ("id", "name", "email", "emailVerified") values ('userCy', 'Cy', 'cy@example.com', true)`);
  await db.query(`insert into "${CONSENT_TABLE}" values ('c3', 'userCy', 'https://agent.example/client.json')`);
  assert.equal((await agentCaller(ask(token({ sub: "userCy" })), byEmail, deps()))?.role, "admin");
  await db.query(`update "lines_user" set "emailVerified" = false where "id" = 'userCy'`);
  assert.equal(await agentCaller(ask(token({ sub: "userCy" })), byEmail, deps()), null);
});

test("an owner kept by LINES_OWNER_ACCOUNT is the owner, whatever is known of their address", async () => {
  await db.query(`insert into "lines_user" ("id", "name", "email", "emailVerified") values ('userDee', 'Dee', 'dee@example.com', true)`);
  await db.query(`insert into "${CONSENT_TABLE}" values ('c4', 'userDee', 'https://agent.example/client.json')`);
  const kept = { env: { ...env(), LINES_OWNER_ACCOUNT: "lines:userDee Dee" } };
  for (const verified of [true, false]) {
    await db.query(`update "lines_user" set "emailVerified" = $1 where "id" = 'userDee'`, [verified]);
    assert.deepEqual(await agentCaller(ask(token({ sub: "userDee" })), kept, deps()), { userId: "userDee", handle: "lines:userDee Dee", role: "owner", clientId: "https://agent.example/client.json" });
  }
});

test("one copy's token is refused by another; a token for another resource, from another issuer, or signed by another key is refused", async () => {
  // Made by another copy for its own /eve/v1/mcp, and brought here.
  const theirs = agentSignIn(env(ELSEWHERE))!;
  assert.equal(await agentCaller(ask(token({ iss: theirs.issuer, aud: theirs.resource })), { env: env() }, deps()), null);
  assert.equal(await agentCaller(ask(token({ aud: `${HERE}/eve/v1/lines/rules` })), { env: env() }, deps()), null);
  assert.equal(await agentCaller(ask(token({ iss: `${ELSEWHERE}/eve/v1/lines/auth` })), { env: env() }, deps()), null);
  assert.equal(await agentCaller(ask(token({}, other)), { env: env() }, deps()), null);
  assert.equal(await agentCaller(ask(token({}, other, "k2")), { env: env() }, deps()), null);
});

test("no token, an expired one, one without the scope, one without a person or an agent, and no database each give null, never a throw", async () => {
  const now = Math.floor(Date.now() / 1000);
  assert.equal(await agentCaller(ask(), { env: env() }, deps()), null);
  assert.equal(await agentCaller(ask("not-a-token"), { env: env() }, deps()), null);
  assert.equal(await agentCaller(ask(token({ iat: now - 7200, exp: now - 3600 })), { env: env() }, deps()), null);
  assert.equal(await agentCaller(ask(token({ scope: "openid" })), { env: env() }, deps()), null);
  assert.equal(await agentCaller(ask(token({ sub: undefined })), { env: env() }, deps()), null);
  assert.equal(await agentCaller(ask(token({ azp: undefined })), { env: env() }, deps()), null);
  assert.equal(await agentCaller(ask(token()), { env: {} }, deps()), null);
  const down = { pool: () => ({ query: async () => Promise.reject(new Error("no database")) }) as unknown as PeoplePool, jwks: async () => JWKS, verify };
  assert.equal(await agentCaller(ask(token()), { env: env() }, down), null);
});
