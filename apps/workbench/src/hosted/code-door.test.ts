// The sign-in page's two presses for a code by email: what each sends, and what the page is told back. Nate's order of Dec 16, C9.
import assert from "node:assert/strict";
import { test } from "node:test";

import { codeDoor } from "./code-door.ts";
import { AT } from "./hosted-place.ts";

/** A made-up server: what it was asked, and what it answers. */
const server = (answer: (path: string, body: Record<string, unknown>) => Response | Promise<Response>) => {
  const asked: { path: string; body: Record<string, unknown>; method: string }[] = [];
  const get = (async (path: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    asked.push({ path, body, method: init?.method ?? "GET" });
    return answer(path, body);
  }) as typeof fetch;
  return { asked, door: codeDoor(get) };
};

test("a code is asked for at the code route, by POST, with the address trimmed, and create only for Create an account", async () => {
  const { asked, door } = server(() => Response.json({ sent: true }));
  assert.deepEqual(await door.send("  dana@example.com ", false), { ok: true });
  assert.deepEqual(await door.send("dana@example.com", true), { ok: true });
  assert.deepEqual(asked, [
    { path: AT.code, method: "POST", body: { email: "dana@example.com" } },
    { path: AT.code, method: "POST", body: { email: "dana@example.com", create: true } },
  ]);
});

test("the server's own words come back as they are: the limit, the wait, a way that is off", async () => {
  const { door } = server(() => Response.json({ why: "That address has had 3 codes in 10 minutes. Wait a while, and ask for one again." }, { status: 429 }));
  assert.deepEqual(await door.send("dana@example.com", false), { ok: false, why: "That address has had 3 codes in 10 minutes. Wait a while, and ask for one again." });
});

test("a code given back signs in only to a page of this Lines' own, and says when it is wrong, used up, or there is no account", async () => {
  const answers: Response[] = [
    Response.json({ in: true, to: "/admin.html?layout=canvas" }),
    Response.json({ in: true, to: "https://evil.example/" }),
    Response.json({ in: true, to: "//evil.example/" }),
    Response.json({ why: "That code is not right, or it has been used. Check it, or ask for a new one." }, { status: 400 }),
    Response.json({ why: "That code had 3 wrong tries, so it is used up. Ask for a new one.", spent: true }, { status: 400 }),
    Response.json({ why: "You have no account here yet. Go back, and press Create an account.", noAccount: true }, { status: 403 }),
  ];
  const { asked, door } = server(() => answers.shift()!);
  assert.deepEqual(await door.enter("dana@example.com", "123 456", "  Dana "), { ok: true, to: "/admin.html?layout=canvas" });
  assert.deepEqual(asked[0], { path: AT.enter, method: "POST", body: { email: "dana@example.com", code: "123456", name: "Dana" } });
  assert.equal((await door.enter("dana@example.com", "123456")).ok, false);
  assert.equal((await door.enter("dana@example.com", "123456")).ok, false);
  assert.deepEqual(await door.enter("dana@example.com", "000000"), { ok: false, why: "That code is not right, or it has been used. Check it, or ask for a new one." });
  assert.deepEqual(await door.enter("dana@example.com", "000000"), { ok: false, why: "That code had 3 wrong tries, so it is used up. Ask for a new one.", spent: true });
  assert.deepEqual(await door.enter("dana@example.com", "123456"), { ok: false, why: "You have no account here yet. Go back, and press Create an account.", noAccount: true });
  // No name is sent where none is given.
  assert.equal("name" in asked[1]!.body, false);
});

test("no answer, or one that is not an answer, is said plainly, and nothing is taken for a sign-in", async () => {
  for (const bad of [() => Promise.reject(new Error("offline")), () => new Response("<html>"), () => Response.json({ in: "yes", to: "/admin.html" })]) {
    const { door } = server(bad as () => Response);
    const got = await door.enter("dana@example.com", "123456");
    assert.equal(got.ok, false);
    assert.match(got.ok ? "" : got.why, /Lines could not be reached|should not/);
  }
});
