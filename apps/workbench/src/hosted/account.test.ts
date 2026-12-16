// Your account's two presses, C5: link GitHub, and unlink it. What each sends, and what the page is told back.
import assert from "node:assert/strict";
import { test } from "node:test";

import { accountDoor, cameByGitHub } from "./account-door.ts";
import { AT } from "./hosted-place.ts";

const server = (answers: Response[]) => {
  const asked: string[] = [];
  const get = (async (path: string, init?: RequestInit) => (asked.push(`${init?.method ?? "GET"} ${path}`), answers.shift()!)) as typeof fetch;
  return { asked, door: accountDoor(get) };
};

test("link: only ever to GitHub's own page, by POST; else the server's own words", async () => {
  const { asked, door } = server([
    Response.json({ to: "https://github.com/login/oauth/authorize?client_id=x&state=y" }),
    Response.json({ to: "https://evil.example/" }),
    Response.json({ why: "GitHub is linked already, as ana." }, { status: 409 }),
  ]);
  assert.deepEqual(await door.link(), { to: "https://github.com/login/oauth/authorize?client_id=x&state=y" });
  assert.ok("why" in (await door.link()));
  assert.deepEqual(await door.link(), { why: "GitHub is linked already, as ana." });
  assert.deepEqual(asked, [`POST ${AT.link}`, `POST ${AT.link}`, `POST ${AT.link}`]);
});

test("unlink: null when it is done, else why", async () => {
  const { door } = server([Response.json({ unlinked: true }), Response.json({ why: "You came in by GitHub, so it is your way in here, and it stays." }, { status: 409 })]);
  assert.equal(await door.unlink(), null);
  assert.match((await door.unlink()) ?? "", /came in by GitHub/);
});

test("one written as their GitHub login came in by it; one written as a Lines account linked it", () => {
  assert.equal(cameByGitHub({ name: "Ana", handle: "ana", github: "ana", role: "admin" }), true);
  assert.equal(cameByGitHub({ name: "Dana", handle: "lines:Xk3 Dana", github: "dana-gh", role: "admin" }), false);
  assert.equal(cameByGitHub({ name: "Dana", handle: "lines:Xk3 Dana", github: null, role: "member" }), false);
});
