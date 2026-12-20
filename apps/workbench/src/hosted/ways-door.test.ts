// Ways in, as the page asks for them: what each press sends, where a browser may be sent, and what is said. Phase K.
import assert from "node:assert/strict";
import { test } from "node:test";

import { waysSaid, removingThem } from "./people-door.ts";
import { AT } from "./hosted-place.ts";
import { type MyWays, removing, rowsOf, saidOf, waysDoor } from "./ways-door.ts";

const server = (answers: (Response | Error)[]) => {
  const asked: [string, unknown][] = [];
  const get = (async (path: string, init?: RequestInit) => {
    asked.push([`${init?.method ?? "GET"} ${path}`, init?.body ? JSON.parse(String(init.body)) : null]);
    const a = answers.shift()!;
    if (a instanceof Error) throw a;
    return a;
  }) as typeof fetch;
  return { asked, door: waysDoor(get) };
};
const day = "2026-12-20T18:00:00.000Z";
const ON = { github: true, google: true, email: true };

test("add: only ever to that way's own page; else the server's own words", async () => {
  const { asked, door } = server([
    Response.json({ to: "https://accounts.google.com/o/oauth2/v2/auth?state=y" }),
    Response.json({ to: "https://accounts.google.com/o/oauth2/v2/auth?state=y" }),
    Response.json({ to: "https://evil.example/" }),
    Response.json({ why: "Google is a way in here already. Nothing changed." }, { status: 409 }),
  ]);
  assert.deepEqual(await door.add("google"), { to: "https://accounts.google.com/o/oauth2/v2/auth?state=y" });
  // Google's page is no place to add GitHub.
  assert.ok("why" in (await door.add("github")));
  assert.ok("why" in (await door.add("google")));
  assert.deepEqual(await door.add("google"), { why: "Google is a way in here already. Nothing changed." });
  assert.deepEqual(asked[0], [`POST ${AT.ways}`, { do: "add", way: "google" }]);
});

test("a code, the code given back, and a remove: null when it is done, else why, and no answer is never taken for done", async () => {
  const { asked, door } = server([Response.json({ sent: true }), Response.json({ added: true }), Response.json({ removed: true }), Response.json({ why: "Used up.", spent: true }, { status: 400 }), Response.json({}), new Error("offline")]);
  assert.deepEqual([await door.code(" me@home.example "), await door.enter("me@home.example", "123456"), await door.remove("google")], [null, null, null]);
  assert.deepEqual(asked.map(([, body]) => body), [{ do: "code", email: "me@home.example" }, { do: "enter", email: "me@home.example", code: "123456" }, { do: "remove", way: "google" }]);
  assert.deepEqual(await door.enter("me@home.example", "123456"), { why: "Used up.", spent: true });
  assert.notEqual(await door.remove("google"), null);
  assert.notEqual(await door.code("me@home.example"), null);
});

test("only the ways that are on are shown, in one order, each with what is so", () => {
  const mine: MyWays = { on: ON, ways: [{ way: "google", as: "gale@example.com", at: day, came: true }, { way: "email", as: "gale@example.com", at: day, came: false, also: true }] };
  assert.deepEqual(rowsOf(mine).map(({ way, is }) => [way, saidOf(way, is)]), [
    ["github", "Not added. Add it to change rules with your own GitHub account, where this Lines asks for it."],
    ["google", "You came in this way, Dec 20. It stays."],
    ["email", "A code sent to it opens this account too."],
  ]);
  assert.deepEqual(rowsOf({ ...mine, on: { ...ON, github: false, email: false } }).map((r) => r.way), ["google"]);
  assert.equal(saidOf("google", { way: "google", as: "a@b.example", at: day, came: false }), "Added Dec 20.");
});

test("what taking a way off does is said before it is done, and GitHub's says whose token writes after", () => {
  for (const way of ["github", "google", "email"] as const) assert.match(removing(way), /Everywhere else you are signed in is signed out\. Your keys and applications stay\.$/);
  assert.match(removing("github"), /go by Lines' own GitHub App/);
});

test("People says each person's ways, and what Remove truly does", () => {
  assert.equal(waysSaid({ ways: [{ way: "github", at: day }, { way: "email", at: null }] }), "GitHub, Dec 20. Email.");
  assert.equal(waysSaid({}), "");
  assert.match(removingThem({ named: true }, "Ana R"), /^This signs Ana R out everywhere, and deletes their pins, notes, keys, connected applications and ways in\. That cannot be undone\. What they said in comments and the drafts they sent you stay\. LINES_ADMINS names them/);
  assert.doesNotMatch(removingThem({ named: false }, "Ana R"), /LINES_ADMINS/);
});
