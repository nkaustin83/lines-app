// What a person keeps follows them, shell Part 5: the browser's copy first, the server as the record, card presses in the browser
// alone, and Forget clearing both. Every name here is made up.
import assert from "node:assert/strict";
import { test } from "node:test";

import { readFileSync } from "node:fs";

import { forgetOlder } from "../own-keys.ts";
import { followingStore, FORGOTTEN_HERE, keptDoor, keyOf, type Kind, type KeptDoor, sentOf, usesWith } from "./kept-store.ts";

const USER = "99";
const memory = (start: Record<string, string> = {}) => {
  const m = new Map(Object.entries(start));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
};
const fakeDoor = (rows: Partial<Record<Kind, unknown>> | null = {}, how: { refuse?: boolean } = {}) => {
  const sent: [Kind, unknown][] = [];
  let forgot = 0;
  const door: KeptDoor = {
    read: async () => (rows === null ? null : { ...rows }),
    keep: async (kind, value) => {
      if (how.refuse) return false;
      sent.push([kind, value]);
      if (rows) {
        if (value === null || value.length === 0) delete rows[kind];
        else rows[kind] = value;
      }
      return true;
    },
    forget: async () => {
      forgot++;
      return how.refuse ? "This Lines could not reach its database. What it keeps for you may still be there. Forget it again in a minute." : null;
    },
  };
  return { door, sent, forgotten: () => forgot };
};
const REF = { app: "lines", type: "rule", id: "made-up-size", label: "made-up-size" };
const use = (did: string, at: string) => ({ at, app: "lines", did, target: REF });
const PINS = JSON.stringify([REF]);
const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));

test("a write lands in the browser first, then goes to the server; usage only as opens, pins and unpins", async () => {
  const base = memory();
  const { door, sent } = fakeDoor();
  const store = followingStore(base, USER, door, { waitMs: 5 });
  store.setItem(keyOf("pins", USER), PINS);
  assert.equal(base.getItem(keyOf("pins", USER)), PINS, "in the browser at once");
  store.setItem(keyOf("usage", USER), JSON.stringify([use("open", "2026-12-17T09:00:00Z"), use("act", "2026-12-17T09:01:00Z"), use("unpin", "2026-12-17T09:02:00Z")]));
  // Something the base keeps that is not one of the three is never sent.
  store.setItem(`wx.lines.settings.${USER}`, "{}");
  await wait();
  assert.deepEqual(sent, [
    ["pins", [REF]],
    ["usage", [use("open", "2026-12-17T09:00:00Z"), use("unpin", "2026-12-17T09:02:00Z")]],
  ]);
  store.removeItem(keyOf("pins", USER));
  await wait();
  assert.deepEqual(sent.at(-1), ["pins", null]);
});

test("writes close together are sent once, as the last one", async () => {
  const base = memory();
  const { door, sent } = fakeDoor();
  const store = followingStore(base, USER, door, { waitMs: 10 });
  for (let i = 0; i < 5; i++) store.setItem(keyOf("notes", USER), JSON.stringify([{ id: `n${i}` }]));
  await wait(40);
  assert.deepEqual(sent, [["notes", [{ id: "n4" }]]]);
});

test("the first time a browser meets the server, its own copy becomes the person's", async () => {
  const base = memory({ [keyOf("pins", USER)]: PINS, [keyOf("usage", USER)]: JSON.stringify([use("act", "2026-12-17T09:00:00Z")]) });
  const { door, sent } = fakeDoor({});
  await followingStore(base, USER, door).start();
  // Pins go; usage that is only card presses has nothing to send, and stays in the browser.
  assert.deepEqual(sent, [["pins", [REF]]]);
  assert.equal(base.getItem(keyOf("usage", USER)), JSON.stringify([use("act", "2026-12-17T09:00:00Z")]));
});

test("after that, the server is the record: what it holds is shown, with this browser's card presses kept beside the uses", async () => {
  const here = [use("open", "2026-12-17T08:00:00Z"), use("done", "2026-12-17T09:30:00Z")];
  const base = memory({ "lines.kept-synced.99": "1", [keyOf("pins", USER)]: "[]", [keyOf("usage", USER)]: JSON.stringify(here) });
  const theirs = [use("open", "2026-12-17T09:00:00Z"), use("pin", "2026-12-17T10:00:00Z")];
  const { door, sent } = fakeDoor({ pins: [REF], usage: theirs });
  await followingStore(base, USER, door).start();
  assert.deepEqual(sent, []);
  assert.equal(base.getItem(keyOf("pins", USER)), PINS);
  assert.deepEqual(JSON.parse(base.getItem(keyOf("usage", USER))!), [theirs[0], use("done", "2026-12-17T09:30:00Z"), theirs[1]]);
});

test("Forget on another device: the server holds none, so this browser shows none, but for its own card presses", async () => {
  const base = memory({ "lines.kept-synced.99": "1", [keyOf("pins", USER)]: PINS, [keyOf("notes", USER)]: "[{}]", [keyOf("usage", USER)]: JSON.stringify([use("open", "2026-12-17T08:00:00Z"), use("later", "2026-12-17T08:10:00Z")]) });
  const { door, sent } = fakeDoor({});
  await followingStore(base, USER, door).start();
  assert.deepEqual(sent, []);
  assert.equal(base.getItem(keyOf("pins", USER)), null);
  assert.equal(base.getItem(keyOf("notes", USER)), null);
  assert.deepEqual(JSON.parse(base.getItem(keyOf("usage", USER))!), [use("later", "2026-12-17T08:10:00Z")]);
});

test("a write that never reached the server is marked, and sent the next time the page opens", async () => {
  const base = memory({ "lines.kept-synced.99": "1" });
  const down = fakeDoor({}, { refuse: true });
  const store = followingStore(base, USER, down.door, { waitMs: 5 });
  store.setItem(keyOf("pins", USER), PINS);
  await wait();
  assert.equal(base.getItem("lines.kept-dirty.99"), '["pins"]');
  // Next time, the server answers, and holds no pins: this browser's is the newer, so it goes, and is not cleared.
  const up = fakeDoor({});
  await followingStore(base, USER, up.door).start();
  assert.deepEqual(up.sent, [["pins", [REF]]]);
  assert.equal(base.getItem(keyOf("pins", USER)), PINS);
  assert.equal(base.getItem("lines.kept-dirty.99"), null);
});

test("a server that does not answer leaves the browser's copy as it is", async () => {
  const base = memory({ "lines.kept-synced.99": "1", [keyOf("pins", USER)]: PINS });
  await followingStore(base, USER, fakeDoor(null).door).start();
  assert.equal(base.getItem(keyOf("pins", USER)), PINS);
});

test("Forget deletes the server's rows, then this browser's three; if the server says no, nothing here goes", async () => {
  const start = { [keyOf("pins", USER)]: PINS, [keyOf("notes", USER)]: "[{}]", [keyOf("usage", USER)]: "[]", [`wx.lines.settings.${USER}`]: "{}" };
  const no = fakeDoor({ pins: [REF] }, { refuse: true });
  const kept = memory(start);
  assert.match((await followingStore(kept, USER, no.door).forget())!, /may still be there/);
  assert.equal(kept.getItem(keyOf("pins", USER)), PINS);
  const yes = fakeDoor({ pins: [REF] });
  const base = memory(start);
  assert.equal(await followingStore(base, USER, yes.door).forget(), null);
  assert.equal(yes.forgotten(), 1);
  for (const kind of ["pins", "notes", "usage"] as const) assert.equal(base.getItem(keyOf(kind, USER)), null, kind);
  assert.equal(base.getItem(`wx.lines.settings.${USER}`), "{}", "what is not kept on the server is not touched");
});

test("sentOf and usesWith keep to lists, and to the newest 500 uses", () => {
  assert.equal(sentOf("pins", "not json"), null);
  assert.equal(sentOf("pins", '{"a":1}'), null);
  assert.equal(sentOf("pins", null), null);
  const many = Array.from({ length: 600 }, (_, i) => use("open", new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString()));
  assert.equal(sentOf("usage", JSON.stringify(many))!.length, 500);
  assert.equal(usesWith(many, null).length, 500);
  assert.deepEqual(usesWith("not a list", null), []);
});

test("Forget takes the Brief's marks out of this browser too, under every name of the account, and leaves everything else and everyone else", async () => {
  // The base keeps them under this key: brief-marks.ts, named for the app by kept-keys.ts.
  assert.match(readFileSync(new URL("../../wxbase/packages/shell/src/brief-marks.ts", import.meta.url), "utf8"), /marksKey = \(user: string, apart\?: string\) => `wx\.brief\.\$\{user\}/);
  const [me, before, other] = ["lines:Xk3v9Qm Lines account", "lines:Xk3v9Qm Dana", "lines:other1 Bo"];
  const marks = JSON.stringify({ done: { "waiting-u1": "Marked done by you." }, later: { "sent-d1": true }, first: "sent-d1" });
  const kept = { [`wx.lines.brief.${other}`]: marks, [`wx.lines.settings.${me}`]: "{}", [`wx.lines.ruleset-drafts.${me}`]: "[1]" };
  const all = { ...kept, [`wx.lines.brief.${me}`]: marks, [`wx.lines.brief.${before}`]: marks, [keyOf("pins", me)]: PINS };
  const store = (m: ReturnType<typeof memory>) => ({ ...m, key: (i: number) => [...m.m.keys()][i] ?? null, get length() { return m.m.size; } });
  // Refused, nothing goes: the marks stay with the rest.
  const no = memory(all);
  assert.match((await followingStore(no, me, fakeDoor({}, { refuse: true }).door).forget())!, /may still be there/);
  assert.deepEqual(Object.fromEntries(no.m), all);
  const yes = store(memory(all));
  assert.equal(await followingStore(yes, me, fakeDoor().door).forget(), null);
  forgetOlder(yes, me, FORGOTTEN_HERE);
  assert.deepEqual(Object.fromEntries(yes.m), kept);
});

test("a Forget with no answer claims nothing: what is kept may still be there, and nothing here goes", async () => {
  const WORDS = "This Lines did not answer. What it keeps for you may still be there. Forget it again in a minute.";
  for (const get of [async () => Promise.reject(new TypeError("made up: offline")), async () => new Response("<html>", { status: 504 }), async () => Response.json({}, { status: 500 })]) {
    const base = memory({ [keyOf("pins", USER)]: PINS });
    assert.equal(await followingStore(base, USER, keptDoor(get as unknown as typeof fetch)).forget(), WORDS);
    assert.equal(base.getItem(keyOf("pins", USER)), PINS);
  }
  const thrown = { ...fakeDoor().door, forget: () => Promise.reject(new Error("made up")) };
  assert.equal(await followingStore(memory(), USER, thrown).forget(), WORDS);
});
