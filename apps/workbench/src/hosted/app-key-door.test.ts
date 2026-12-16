// The owner's box for Lines' GitHub App key, C6: what each press sends, and that nothing of a key comes back.
import assert from "node:assert/strict";
import { test } from "node:test";

import { APP_KEY as SERVER } from "../../server/app-token.ts";
import { APP_KEY, appKeyDoor } from "./app-key-door.ts";

test("the page and the server name the same route", () => assert.equal(APP_KEY, SERVER));

test("look, keep, and own tokens only: each says what is kept, and nothing of the key; else why", async () => {
  const asked: { method: string; body: unknown }[] = [];
  const answers = [
    Response.json({ kept: false, keptAt: null, ownTokensOnly: false }),
    Response.json({ kept: true, keptAt: "2026-12-16T20:00:00.000Z", ownTokensOnly: false, sealed: "v1.x.y.z" }),
    Response.json({ why: "That is not a GitHub App's private key." }, { status: 400 }),
    Response.json({ kept: true, keptAt: null, ownTokensOnly: true }),
  ];
  const door = appKeyDoor((async (_p: string, init?: RequestInit) => (asked.push({ method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : null }), answers.shift()!)) as typeof fetch);
  assert.deepEqual(await door.look(), { kept: false, keptAt: null, ownTokensOnly: false });
  // Whatever else the answer holds is not taken.
  assert.deepEqual(await door.keep("the pasted .pem"), { kept: true, keptAt: "2026-12-16T20:00:00.000Z", ownTokensOnly: false });
  assert.deepEqual(await door.keep("nope"), { why: "That is not a GitHub App's private key." });
  assert.deepEqual(await door.ownTokensOnly(true), { kept: true, keptAt: null, ownTokensOnly: true });
  assert.deepEqual(asked, [{ method: "GET", body: null }, { method: "POST", body: { do: "keep", key: "the pasted .pem" } }, { method: "POST", body: { do: "keep", key: "nope" } }, { method: "POST", body: { do: "own-tokens-only", on: true } }]);
});
