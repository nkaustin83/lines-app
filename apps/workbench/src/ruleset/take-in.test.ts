// A draft sent to the owner, taken in by Keep writing or Convert, over the page's own inbox and a made-up server: it is the owner's once
// the server lets it go, it is there once, and no one's words are lost.
import assert from "node:assert/strict";
import { test } from "node:test";

import { emptyRule } from "../drafts/rule-draft.ts";
import { inbox } from "../hosted/hosted-place.ts";
import { NOT_THERE } from "./asks.ts";
import type { Host } from "./place.ts";
import { readRuleset } from "./read.ts";
import { rulesDoor } from "./rules-door.ts";
import { CANNOT_TELL, CANNOT_TELL_DELETED, NO_ANSWER, NO_ROOM, SENT_AGAIN, SENT_AGAIN_UNREAD } from "./take-in.ts";

const NATE = { kind: "person", id: "nate", name: "Nate" } as const;
const ID = "0b7e1c52-94d3-4f0a-8c61-5d2f7a90e3b4";
const KEY = `sent:${ID}`;
const rule = { ...emptyRule("bo"), id: "stale", question: "Pick whether this GitHub issue is stale.", options: [{ id: "stale", sentence: "Old." }, { id: "not-stale", sentence: "New." }] };
const labels = { project: "eve", workflow: "new-issues", type: "flag", tags: [] };
const storeOf = () => {
  const m = new Map<string, string>();
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const beat = () => new Promise((r) => setTimeout(r, 5));

/** How the made-up server meets a take, and how it meets a read. `lost` does the take, and its answer never comes. */
type Take = "good" | "refuses" | "silent" | "lost" | "not ours" | "no rights";
const ROW = { id: ID, by: "bo", rule, labels, sentAt: "2026-12-21T19:30:00.000Z" };
/** The same draft, sent again: the server keeps its id, and changes its words and its time in place. */
const AGAIN = { ...ROW, sentAt: "2026-12-21T19:45:00.000Z", rule: { ...rule, question: "Pick whether it is stale, a year with nothing new." }, labels: { ...labels, tags: ["old"] } };
const serverOf = () => {
  const s = { held: [ROW] as (typeof ROW | typeof AGAIN)[], take: "good" as Take, reads: true, takes: 0, before: null as (() => void) | null };
  const get = (async (_: string, init?: RequestInit) => {
    if (init?.method !== "POST") return s.reads ? Response.json({ drafts: s.held }) : Response.json({ why: "made up: no database" }, { status: 503 });
    s.takes++;
    s.before?.();
    const { id, sentAt } = JSON.parse(String(init.body)) as { id: string; sentAt?: string };
    if (s.take === "refuses") return Response.json({ why: "made up: no database" }, { status: 503 });
    if (s.take === "no rights") return Response.json({ why: "made up: not yours" }, { status: 403 });
    if (s.take === "not ours") return new Response("<html>Sign in to this network</html>", { headers: { "content-type": "text/html" } });
    if (s.take === "silent") throw new TypeError("made up: offline");
    const row = s.held.find((d) => d.id === id);
    // As server/drafts.ts does it: a page that says no time takes it as it is.
    const newer = row !== undefined && sentAt !== undefined && row.sentAt !== sentAt;
    if (!newer) s.held = s.held.filter((d) => d.id !== id);
    if (s.take === "lost") throw new TypeError("made up: the answer was lost");
    return Response.json({ id, taken: row !== undefined && !newer, ...(newer ? { newer } : row ? { rule: row.rule, labels: row.labels } : {}) });
  }) as unknown as typeof fetch;
  return { s, get };
};

/** The owner's Rules on one page of one browser. `store` is the browser's own, so two pages of it share one. */
const pageOf = async (server: ReturnType<typeof serverOf>, store = storeOf()) => {
  const wrote: string[] = [];
  const place = {
    read: async () => ({ files: {}, answers: null }),
    convert: async (d: { rule: { id: string } }) => (wrote.push(d.rule.id), `${d.rule.id} is in Rules, accepted.`),
  };
  const host = { place, line: () => ({ says: "", press: null }), pressed: async () => {} } as unknown as Host;
  const door = rulesDoor({ built: await readRuleset({}, null, "nate"), me: NATE, owner: "nate", store, drafter: "Nate, by hand", host, inbox: inbox(server.get) });
  await beat();
  const rows = () => door.now().items.filter((i) => i.state === "draft").map((i) => [i.key.startsWith("sent:") ? "sent" : "own", i.rule.id, i.rule.question]);
  return { door, store, wrote, rows };
};
const SENT_ROW = [["sent", "stale", rule.question]];
const OWN_ROW = [["own", "stale", rule.question]];

test("taken: Keep writing gives the owner's own draft, with every word, and it is there once", async () => {
  const server = serverOf();
  const { door, rows } = await pageOf(server);
  assert.deepEqual(rows(), SENT_ROW);
  const got = await door.takeIn!(KEY);
  assert.ok("key" in got && got.key.startsWith("draft-"));
  assert.deepEqual([rows(), server.s.held], [OWN_ROW, []]);
  const mine = door.now().items.find((i) => "key" in got && i.key === got.key)!;
  assert.deepEqual([mine.rule.options, mine.labels.project, mine.rule.draftedBy], [rule.options, "eve", "bo"]);
});

test("taken: Convert converts it, once", async () => {
  const server = serverOf();
  const { door, rows, wrote } = await pageOf(server);
  assert.equal((await door.convert(KEY)).outcome, "done");
  assert.deepEqual([wrote, rows(), server.s.held], [["stale"], [], []]);
});

test("sent again since the page read it: no press takes or deletes it, answered or not; the page shows the newer words, and the next press takes those", async () => {
  for (const take of ["good", "lost", "refuses"] as const)
    for (const press of ["Keep writing", "Convert", "Delete"] as const) {
      const server = serverOf();
      const { door, rows, wrote, store } = await pageOf(server);
      [server.s.held, server.s.take] = [[AGAIN], take];
      const pressed = async () => (press === "Keep writing" ? await door.takeIn!(KEY) : press === "Convert" ? await door.convert(KEY) : await door.change(KEY, "delete", true));
      assert.deepEqual(rows(), SENT_ROW, "the page still shows the words it read");
      assert.deepEqual(await pressed(), { ...(press === "Keep writing" ? {} : { outcome: "refused" }), why: SENT_AGAIN }, `${press}, ${take}`);
      assert.deepEqual([rows(), server.s.held, wrote], [[["sent", "stale", AGAIN.rule.question]], [AGAIN], []]);
      // The words it had read are not given back as a draft of the owner's own, though another browser takes it now: the sender changed them.
      server.s.held = [];
      assert.deepEqual((await pageOf(server, store)).rows(), []);
      server.s.held = [AGAIN];
      assert.deepEqual((await pageOf(server, store)).rows(), [["sent", "stale", AGAIN.rule.question]]);
      server.s.take = "good";
      const got = await pressed();
      if (press === "Keep writing") assert.deepEqual(["key" in got, door.now().items.find((i) => i.state === "draft")!.labels.tags], [true, ["old"]]);
      else assert.equal("outcome" in got && got.outcome, "done");
      assert.deepEqual([rows(), server.s.held, wrote], [press === "Keep writing" ? [["own", "stale", AGAIN.rule.question]] : [], [], press === "Convert" ? ["stale"] : []]);
    }
  assert.match(SENT_AGAIN, /^It was sent again .* left as it is\. Read it as it is now, and press again\.$/);
});

test("sent again since the page read it, and the drafts cannot be read again: it is left, and the page says to reload, not to read what it does not show", async () => {
  const server = serverOf();
  const { door, rows } = await pageOf(server);
  [server.s.held, server.s.reads] = [[AGAIN], false];
  assert.deepEqual(await door.takeIn!(KEY), { why: SENT_AGAIN_UNREAD });
  assert.deepEqual(await door.change(KEY, "delete", true), { outcome: "refused", why: SENT_AGAIN_UNREAD });
  assert.deepEqual([rows(), server.s.held], [SENT_ROW, [AGAIN]]);
  assert.match(SENT_AGAIN_UNREAD, /left as it is\. Reload this page to read it\.$/);
});

test("a browser with no room to keep the words takes nothing, and says so", async () => {
  const server = serverOf();
  const store = storeOf();
  const { door, rows, wrote } = await pageOf(server, store);
  store.setItem = () => {
    throw new DOMException("made up: full", "QuotaExceededError");
  };
  assert.deepEqual(await door.takeIn!(KEY), { why: NO_ROOM });
  assert.deepEqual(await door.convert(KEY), { outcome: "refused", why: NO_ROOM });
  assert.deepEqual([server.s.takes, server.s.held.length, rows(), wrote], [0, 1, SENT_ROW, []]);
});

for (const take of ["refuses", "silent", "not ours", "no rights"] as const)
  test(`not taken, and it is still there (${take}): nothing opens or converts, the words are Delete's, and the next press takes it`, async () => {
    const server = serverOf();
    const { door, rows, wrote } = await pageOf(server);
    server.s.take = take;
    assert.deepEqual(await door.takeIn!(KEY), { why: NO_ANSWER });
    assert.deepEqual(await door.convert(KEY), { outcome: "refused", why: NO_ANSWER });
    assert.deepEqual(await door.change(KEY, "delete", true), { outcome: "refused", why: NO_ANSWER });
    assert.equal(NO_ANSWER, "This Lines did not answer. The draft is still here, so try again.");
    assert.deepEqual([rows(), wrote, server.s.held.length], [SENT_ROW, [], 1]);
    server.s.take = "good";
    assert.ok("key" in (await door.takeIn!(KEY)));
    assert.deepEqual(rows(), OWN_ROW);
  });

test("no answer, and it is gone on reading again: it opens from the words the page holds, and Convert converts it", async () => {
  for (const press of ["takeIn", "convert"] as const) {
    const server = serverOf();
    const { door, rows, wrote } = await pageOf(server);
    server.s.take = "lost";
    if (press === "takeIn") {
      assert.ok("key" in (await door.takeIn!(KEY)));
      assert.deepEqual(rows(), OWN_ROW);
    } else {
      assert.equal((await door.convert(KEY)).outcome, "done");
      assert.deepEqual([wrote, rows()], [["stale"], []]);
    }
  }
});

test("no answer, and the inbox cannot be read: nothing opens, it says so and to reload, and after the reload the words are there, once", async () => {
  for (const went of [true, false]) {
    const server = serverOf();
    const { door, rows, wrote, store } = await pageOf(server);
    [server.s.take, server.s.reads] = [went ? "lost" : "silent", false];
    assert.deepEqual(await door.takeIn!(KEY), { why: CANNOT_TELL });
    assert.deepEqual(await door.convert(KEY), { outcome: "refused", why: CANNOT_TELL });
    assert.match(CANNOT_TELL, /could not tell.*Reload/);
    assert.deepEqual([rows(), wrote], [SENT_ROW, []]);
    // Reloaded while it still cannot be read, and then once it can.
    assert.deepEqual((await pageOf(server, store)).rows(), []);
    server.s.reads = true;
    const again = await pageOf(server, store);
    assert.deepEqual(again.rows(), went ? OWN_ROW : SENT_ROW);
    assert.deepEqual((await pageOf(server, store)).rows(), went ? OWN_ROW : SENT_ROW, "and a third load makes no second copy");
  }
});

test("another tab took it: it says it is not there, and makes no second copy", async () => {
  for (const press of ["takeIn", "convert"] as const) {
    const server = serverOf();
    const [one, two] = [await pageOf(server), await pageOf(server)];
    assert.ok("key" in (await one.door.takeIn!(KEY)));
    // The second page has not read again, so its row still stands.
    assert.deepEqual(two.rows(), SENT_ROW);
    if (press === "takeIn") assert.deepEqual(await two.door.takeIn!(KEY), { why: NOT_THERE });
    else assert.deepEqual(await two.door.convert(KEY), { outcome: "refused", why: NOT_THERE });
    assert.deepEqual([two.rows(), two.wrote], [[], []]);
    // And once its row has gone, a press that was on its way says the same.
    assert.deepEqual(await two.door.takeIn!(KEY), { why: NOT_THERE });
  }
});

test("another tab of this browser took it, and this one's answer was lost: this browser holds it already, so there is no second copy", async () => {
  const server = serverOf();
  const store = storeOf();
  const [one, two] = [await pageOf(server, store), await pageOf(server, store)];
  assert.ok("key" in (await one.door.takeIn!(KEY)));
  server.s.take = "lost";
  assert.deepEqual(await two.door.takeIn!(KEY), { why: NOT_THERE });
  assert.deepEqual(two.rows(), OWN_ROW);
});

test("a take that no one heard, and that went through late: the next press opens it from the words, and is not told it is gone", async () => {
  const server = serverOf();
  const { door, rows } = await pageOf(server);
  server.s.take = "silent";
  assert.deepEqual(await door.takeIn!(KEY), { why: NO_ANSWER });
  // It reaches the server only now.
  [server.s.held, server.s.take] = [[], "good"];
  assert.ok("key" in (await door.takeIn!(KEY)));
  assert.deepEqual(rows(), OWN_ROW);
});

test("two tabs, and the answer to the one that took it is lost: it opens there, and the other says it is not there, so there is one copy", async () => {
  const shared = storeOf();
  for (const stores of [[shared, shared], [storeOf(), storeOf()]] as const) {
    const server = serverOf();
    const [first, second] = [await pageOf(server, stores[0]), await pageOf(server, stores[1])];
    server.s.take = "lost";
    assert.ok("key" in (await first.door.takeIn!(KEY)));
    server.s.take = "good";
    assert.deepEqual(await second.door.takeIn!(KEY), { why: NOT_THERE });
    // Each tab, opened again: one browser holds it for both, and of two browsers only the first does.
    const [a, b] = [(await pageOf(server, stores[0])).rows(), (await pageOf(server, stores[1])).rows()];
    assert.deepEqual([a, b, server.s.takes], [OWN_ROW, stores[1] === shared ? OWN_ROW : [], 2]);
  }
});

test("two presses at once are one take: one draft, and both get it", async () => {
  const server = serverOf();
  const { door, rows } = await pageOf(server);
  const [a, b] = await Promise.all([door.takeIn!(KEY), door.takeIn!(KEY)]);
  assert.deepEqual(a, b);
  assert.deepEqual([server.s.takes, rows()], [1, OWN_ROW]);
});

test("a page that closed while the take was on its way: another page leaves it alone at first, and gives the words back a minute later", async () => {
  const server = serverOf();
  const store = storeOf();
  const { door } = await pageOf(server, store);
  // The page is closed as the server does it: what it kept on the device is all there is.
  let kept = "";
  server.s.before = () => void (kept = [...store.m].find(([k]) => k.includes("taking"))![1]);
  await door.takeIn!(KEY);
  const later = (at: number) => {
    const s = storeOf();
    s.setItem("wx.lines.taking.nate", JSON.stringify((JSON.parse(kept) as object[]).map((k) => ({ ...k, at }))));
    return s;
  };
  assert.deepEqual((await pageOf(server, later(Date.now()))).rows(), []);
  assert.deepEqual((await pageOf(server, later(Date.now() - 61_000))).rows(), OWN_ROW);
});

test("Delete: gone however it went, never brought back from this device, and said plainly where it cannot be told", async () => {
  for (const take of ["good", "lost"] as const) {
    const server = serverOf();
    const { door, rows, store } = await pageOf(server);
    server.s.take = "silent";
    await door.takeIn!(KEY);
    server.s.take = take;
    assert.equal((await door.change(KEY, "delete", true)).outcome, "done");
    assert.deepEqual([rows(), (await pageOf(server, store)).rows()], [[], []]);
  }
  const server = serverOf();
  const { door, rows } = await pageOf(server);
  [server.s.take, server.s.reads] = ["silent", false];
  assert.deepEqual(await door.change(KEY, "delete", true), { outcome: "refused", why: CANNOT_TELL_DELETED });
  assert.deepEqual(rows(), SENT_ROW);
});
