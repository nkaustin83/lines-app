// What may make the sign-in server fetch a stranger's address, G2 redone: nothing a stranger, or one who waits, can make it fetch.
// Rules alone; the install runs them through the plugin. Every name and address is made up.
import assert from "node:assert/strict";
import { test } from "node:test";

import { AUTHORIZE_PATH, isOwnAuthorize, mayFetchClientJwks, mayFetchMetadata, signInFirst } from "./agent-gate.ts";

const CLIENT = "https://agent.example/client.json";
const ORIGIN = "https://lines.example";
const facts = (path: string, role: string | null, known = false) => ({ path, role: async () => role, allowedBefore: async (id: string) => known && id === CLIENT });

test("at authorize, a document is fetched only for a signed-in person who may connect; a stranger or one who waits causes none", async () => {
  for (const role of ["owner", "admin", "member"]) assert.equal(await mayFetchMetadata(CLIENT, facts("/oauth2/authorize", role)), true, role);
  for (const role of [null, "waiting", "stranger"]) assert.equal(await mayFetchMetadata(CLIENT, facts("/oauth2/authorize", role)), false, String(role));
});

test("at token and refresh, which come with no session, only a client someone here already allowed is looked up", async () => {
  assert.equal(await mayFetchMetadata(CLIENT, facts("/oauth2/token", null, true)), true);
  assert.equal(await mayFetchMetadata(CLIENT, facts("/oauth2/token", null, false)), false);
  assert.equal(await mayFetchMetadata("https://stranger.example/client.json", facts("/oauth2/token", null, true)), false);
  assert.equal(await mayFetchMetadata(CLIENT, facts("/oauth2/revoke", null, true)), true);
});

test("anywhere else, and on any failure to tell, nothing is fetched; a client's own key set never is", async () => {
  for (const path of ["/oauth2/register", "/oauth2/userinfo", "/oauth2/introspect", "/oauth2/get-client", ""]) assert.equal(await mayFetchMetadata(CLIENT, facts(path, "owner", true)), false, path);
  assert.equal(await mayFetchMetadata(CLIENT, { path: "/oauth2/authorize", role: async () => Promise.reject(new Error("no database")), allowedBefore: async () => true }), false);
  assert.equal(await mayFetchMetadata(CLIENT, { path: "/oauth2/token", role: async () => null, allowedBefore: async () => Promise.reject(new Error("no database")) }), false);
  assert.equal(mayFetchClientJwks(), false);
});

test("in front of authorize: one who may connect goes on; a stranger or one who waits signs in first and comes back to the same request", () => {
  const ask = new Request(`${ORIGIN}${AUTHORIZE_PATH}?client_id=${encodeURIComponent(CLIENT)}&state=s1&code_challenge=x`);
  assert.equal(signInFirst(ask, "member"), null);
  for (const role of [null, "waiting"]) {
    const sent = signInFirst(ask, role)!;
    assert.equal(sent.status, 302);
    const to = new URL(sent.headers.get("location")!, ORIGIN);
    assert.equal(to.pathname, "/admin.html");
    assert.equal(to.searchParams.get("then"), `${AUTHORIZE_PATH}?client_id=${encodeURIComponent(CLIENT)}&state=s1&code_challenge=x`);
  }
  // Any other path is not this step's.
  assert.equal(signInFirst(new Request(`${ORIGIN}/eve/v1/lines/rules`), null), null);
});

test("a sign-in comes back only to this copy's own authorize request, never elsewhere", () => {
  assert.equal(isOwnAuthorize(`${AUTHORIZE_PATH}?client_id=x`, ORIGIN), true);
  for (const back of [
    "https://evil.example/eve/v1/lines/auth/oauth2/authorize?client_id=x",
    "//evil.example/eve/v1/lines/auth/oauth2/authorize?x",
    `${AUTHORIZE_PATH}/../token?x`,
    `${AUTHORIZE_PATH}`,
    `${AUTHORIZE_PATH}?x#frag`,
    "/admin.html",
    "",
    null,
  ])
    assert.equal(isOwnAuthorize(back, ORIGIN), false, String(back));
});
