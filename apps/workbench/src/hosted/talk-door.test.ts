// Comments, shell Part 6, the page's side: what the base posts as the server takes it, the person's own lines named by the page's id
// for them, polling that hears only what is new and stops when told, and Lines' seam handing talk to the door. Made-up names only.
import assert from "node:assert/strict";
import { test } from "node:test";

import { linesSeam } from "../seam/lines-seam.ts";
import { asSeen, bodyOf, SAME_MS, talkDoor } from "./talk-door.ts";

const RULE = { app: "lines", type: "rule", id: "made-up-size", label: "made-up-size" };
const caller = { who: { kind: "person" as const, id: "Mallory", name: "Mallory" }, how: "click" as const, where: "web" as const };
const line = (more: object = {}) => ({ id: "l1", to: { record: RULE }, by: { kind: "person" as const, id: "mallory", name: "Mallory" }, at: "2026-12-17T09:00:00.000Z", words: "Hi.", names: [], was: [], ...more });

test("what the base posts goes to the server as a rule's line; a thread or a talk saved as a record is not kept here", () => {
  assert.deepEqual(bodyOf({ caller, line: { do: "say", id: "l1", to: { record: RULE }, words: "Hi.", names: [], replyTo: "l0" } }), { do: "say", id: "l1", rule: "made-up-size", words: "Hi.", names: [], replyTo: "l0" });
  assert.deepEqual(bodyOf({ caller, line: { do: "change", id: "l1", words: "Hello.", names: [] } }), { do: "change", id: "l1", words: "Hello.", names: [] });
  assert.deepEqual(bodyOf({ caller, line: { do: "remove", id: "l1" } }), { do: "remove", id: "l1" });
  assert.match(bodyOf({ caller, line: { do: "say", id: "l1", to: { thread: "t1" }, words: "Hi.", names: [] } }) as string, /on a rule only/);
  assert.match(bodyOf({ caller, line: { do: "say", id: "l1", to: { record: { ...RULE, type: "need" } }, words: "Hi.", names: [] } }) as string, /on a rule only/);
  assert.match(bodyOf({ caller, line: { do: "start", thread: { id: "t1", title: "T", about: [RULE], people: [caller.who] }, id: "l1", words: "Hi.", names: [] } }) as string, /no threads yet/);
});

test("a line the server says is theirs is named by the page's own id for them, and the server's word goes", () => {
  assert.deepEqual(asSeen({ ...line(), mine: true }, "Mallory").by, { kind: "person", id: "Mallory", name: "Mallory" });
  assert.deepEqual(asSeen({ ...line(), mine: false }, "Mallory").by, line().by);
  assert.equal("mine" in asSeen({ ...line(), mine: true }, "Mallory"), false);
});

test("polling: the first answer sets where to ask from; each next tells what landed; hidden, it does not ask; stopped, it ends", async () => {
  const asked: string[] = [];
  let shown = true;
  const answers = [{ now: "2026-12-17T09:00:00.000Z", landed: [{ on: RULE, line: "old" }] }, { now: "2026-12-17T09:00:04.000Z", landed: [{ on: RULE, line: "l1" }] }, { now: "2026-12-17T09:00:08.000Z", landed: [] }];
  const get = (async (url: string) => {
    asked.push(decodeURIComponent(String(url).split("landed=")[1] ?? ""));
    return Response.json(answers.shift() ?? { now: "2026-12-17T09:00:12.000Z", landed: [] });
  }) as typeof fetch;
  const heard: string[] = [];
  const stop = talkDoor(get, { everyMs: 10, looked: () => shown }).landed((l) => heard.push(l.line));
  await new Promise((r) => setTimeout(r, 35));
  assert.deepEqual(heard, ["l1"], "what was there before the page is not news");
  assert.equal(asked[1], "2026-12-17T09:00:00.000Z");
  shown = false;
  const before = asked.length;
  await new Promise((r) => setTimeout(r, 35));
  assert.equal(asked.length, before, "a hidden page does not ask");
  stop();
  shown = true;
  await new Promise((r) => setTimeout(r, 35));
  assert.equal(asked.length, before, "stopped, it asks no more");
});

test("Lines' seam: rules have channels; talk, post, seen and heard go through the door; with none, there is no talk", async () => {
  const calls: string[] = [];
  const talk = {
    channel: async (rule: string, me: string) => (calls.push(`channel ${rule} ${me}`), { on: RULE, gone: false, lines: [], seen: null }),
    post: async (_p: unknown, me: string) => (calls.push(`post ${me}`), { posted: false as const, why: "x" }),
    seen: async (rule: string) => void calls.push(`seen ${rule}`),
    heard: async (me: string) => (calls.push(`heard ${me}`), { talk: [], named: [], threads: [] }),
    landed: () => () => {},
    people: async () => [],
  };
  const seam = linesSeam({ owner: "made-up-owner", talk });
  assert.equal(seam.channels?.(RULE), true);
  assert.equal(seam.channels?.({ ...RULE, type: "need" }), false);
  await seam.talk(RULE, caller.who);
  await seam.post({ caller, line: { do: "remove", id: "l1" } });
  await seam.seen(RULE, caller.who, "2026-12-17T09:00:00.000Z");
  await seam.heard(caller.who);
  assert.deepEqual(calls, ["channel made-up-size Mallory", "post Mallory", "seen made-up-size", "heard Mallory"]);
  // The agent says nothing here, and a record that is not a rule has no talk.
  assert.equal((await seam.post({ caller: { ...caller, who: { kind: "agent", name: "eve", actingFor: "Mallory" } }, line: { do: "say", id: "l2", to: { record: RULE }, words: "x", names: [], answers: "l1" } })).posted, false);
  assert.deepEqual((await seam.talk({ ...RULE, type: "need" }, caller.who)).lines, []);
  const none = linesSeam({ owner: "made-up-owner" });
  assert.equal(none.channels, undefined);
  assert.equal((await none.post({ caller, line: { do: "remove", id: "l1" } })).posted, false);
});

test("a comment that may have been said keeps its id: the same words said again are that one, and other words, another place, or ten minutes later are not", async () => {
  const kept = new Map<string, string>();
  let meets: "good" | "lost" | "silent" | "not sent" | "refused" = "good";
  const ids: string[] = [];
  const get = (async (_: string, init: RequestInit) => {
    const { id, words } = JSON.parse(String(init.body)) as { id: string; words: string };
    ids.push(id);
    if (meets === "not sent") throw new TypeError("made up: offline");
    if (meets === "refused") return Response.json({ why: "That is not a comment Lines keeps. Nothing was said." }, { status: 400 });
    if (!kept.has(id)) kept.set(id, words);
    if (meets === "lost") throw new TypeError("made up: the answer was lost");
    if (meets === "silent") return Response.json({ why: "This Lines could not reach its database. Look again before you press again." }, { status: 503 });
    return Response.json({ posted: true, line: { ...line({ id, words: kept.get(id) }), mine: true } });
  }) as unknown as typeof fetch;
  let at = 0;
  const door = talkDoor(get, { now: () => at });
  // The base makes a new id at each press.
  let n = 0;
  const say = (words: string, more: object = {}) => door.post({ caller, line: { do: "say", id: `new-${++n}`, to: { record: RULE }, words, names: [], ...more } }, "Mallory");
  for (const how of ["lost", "silent", "not sent"] as const) {
    [meets, n, at] = [how, 0, 0];
    kept.clear();
    ids.length = 0;
    const got = await say("Made-up words.");
    assert.ok(!got.posted);
    // Each sentence is kept whole by its own spaces, and a line may end between them.
    assert.deepEqual(got.why.split(" ").map((s) => s.replaceAll("\u00a0", " ")), [`This Lines ${how === "silent" ? "could not reach its database" : "did not answer"}.`, "Look again before you press again."]);
    meets = "good";
    at = SAME_MS - 1;
    assert.equal((await say("Made-up words.")).posted, true);
    assert.deepEqual([ids, [...kept]], [["new-1", "new-1"], [["new-1", "Made-up words."]]], how);
    // It is said, so the same words again are a comment of their own.
    await say("Made-up words.");
    assert.equal(ids.at(-1), "new-3");
  }
  for (const [what, words, more, after] of [["other words", "Other words.", {}, 0], ["a reply", "Made-up words.", { replyTo: "l0" }, 0], ["later", "Made-up words.", {}, SAME_MS]] as const) {
    [meets, n, at] = ["lost", 0, 0];
    await say("Made-up words.");
    [meets, at] = ["good", after];
    await say(words, more);
    assert.equal(ids.at(-1), "new-2", what);
  }
  // One that was refused was not said, so nothing is kept of it.
  [meets, n] = ["refused", 0];
  await say("Made-up words.");
  meets = "good";
  await say("Made-up words.");
  assert.equal(ids.at(-1), "new-2");
  // One too long for a phone's line may break inside.
  const long = `${"Made-up words ".repeat(5)}end.`;
  const refused = await talkDoor((async () => Response.json({ why: `${long} No.` }, { status: 400 })) as unknown as typeof fetch).post({ caller, line: { do: "remove", id: "l9" } }, "Mallory");
  assert.deepEqual(refused, { posted: false, why: `${long} No.` });
  // A change goes by the comment's own id.
  await door.post({ caller, line: { do: "change", id: "l9", words: "Made-up words.", names: [] } }, "Mallory");
  assert.equal(ids.at(-1), "l9");
});

test("comments that could not be read say that, and nothing of what was said", async () => {
  for (const get of [async () => new Response("<html>", { status: 502 }), async () => Response.json({}, { status: 500 })]) await assert.rejects(talkDoor(get as unknown as typeof fetch).channel("made-up-size", "Mallory"), { message: "This Lines did not answer, so the comments could not be read." });
});
