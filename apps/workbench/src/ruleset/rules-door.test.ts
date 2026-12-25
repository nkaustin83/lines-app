// The workbench's Rules, over a made-up folder.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { emptyRule } from "../drafts/rule-draft.ts";
import type { FolderDoor } from "./browser-folder.ts";
import { type Dir, placeOf } from "./folder.ts";
import { madeUpFolder, yesesFor } from "./made-up-folder.ts";
import { type Host, Refused } from "./place.ts";
import { readRuleset } from "./read.ts";
import { rulesDoor } from "./rules-door.ts";

const TYPE = JSON.stringify({ ...JSON.parse(readFileSync(new URL("../../../../rules/type/rule.json", import.meta.url), "utf8")), acceptedBy: "nate", acceptedAt: "2026-12-08T10:00:00-06:00" });
const ANSWERS = JSON.stringify({ kind: "lines-answers", about: "", answers: [] });
const NATE = { kind: "person", id: "nate", name: "Nate" } as const;
const rule = { ...emptyRule("A test"), id: "stale", question: "Pick whether this GitHub issue is stale.", options: [{ id: "stale", sentence: "Old." }, { id: "not-stale", sentence: "New." }] };
const labels = { project: "eve", workflow: "new-issues", type: "flag", tags: [] };
const storeOf = (kept: Record<string, string> = {}) => {
  const m = new Map(Object.entries(kept));
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const folderOf = (dir: Dir | null, how: Partial<FolderDoor> = {}): FolderDoor => ({ can: true, kept: async () => null, open: async () => true, ask: async () => true, pick: async () => dir, keep: async () => {}, ...how });
/** Waits for what must come, up to two seconds, so a busy machine is never read as a fault. */
const until = async (there: () => boolean) => {
  for (let i = 0; i < 400 && !there(); i++) await new Promise((r) => setTimeout(r, 5));
};
const setUp = async (how: { me?: typeof NATE | { kind: "person"; id: string; name: string }; folder?: FolderDoor; store?: ReturnType<typeof storeOf>; files?: Record<string, string> } = {}) => {
  const at = madeUpFolder(how.files ?? { "rules/type/rule.json": TYPE, "sheets/data/answers.json": ANSWERS });
  const store = how.store ?? storeOf();
  const door = rulesDoor({ built: await readRuleset({ "rules/type/rule.json": TYPE, ...(await yesesFor(TYPE)) }, null, "nate"), me: how.me ?? NATE, owner: "nate", store, folder: how.folder ?? folderOf(at.dir), placeOf: (d) => placeOf(d, () => assert.fail("not an admin's own")), drafter: "Nate, by hand" });
  await new Promise((r) => setTimeout(r, 5));
  return { at, store, door, row: (id: string) => door.now().items.find((i) => i.rule.id === id) };
};

test("Convert opens the folder, writes, and Rules shows the rule accepted and not committed yet, with nothing else run", async () => {
  const { door, row, at } = await setUp();
  const key = door.start(rule, labels);
  assert.equal(row("stale")?.state, "draft");
  assert.deepEqual(await door.convert(key), { outcome: "done", says: "stale is in Rules, accepted, and not committed yet." });
  const now = door.now().items.filter((i) => i.rule.id === "stale");
  assert.deepEqual(now.map((i) => [i.state, i.uncommitted]), [["accepted", true]]);
  assert.equal(at.writes.at(-1), "sheets/data/answers.json");
});

test("with the folder not opened, Convert writes nothing, says why, and the draft stays", async () => {
  const { door, row, at } = await setUp({ folder: folderOf(null) });
  const got = await door.convert(door.start(rule, labels));
  assert.ok(got.outcome === "refused" && got.why.includes("not open"), JSON.stringify(got));
  assert.equal(row("stale")?.state, "draft");
  assert.deepEqual(at.writes, []);
});

test("another person's press converts nothing", async () => {
  const { door, at } = await setUp({ me: { kind: "person", id: "ana", name: "Ana" } });
  const got = await door.convert(door.start(rule, labels));
  assert.equal(got.outcome, "refused");
  assert.deepEqual(at.writes, []);
});

test("over an accepted rule it asks first, and then the file loses its old acceptance", async () => {
  const { door, at } = await setUp();
  const key = door.start({ ...rule, id: "type" }, labels);
  assert.equal((await door.convert(key)).outcome, "asks");
  assert.deepEqual(at.writes, []);
  await new Promise((r) => setTimeout(r, 520));
  assert.equal((await door.convert(key)).outcome, "done");
  assert.equal(JSON.parse(at.files["rules/type/rule.json"] ?? "").acceptedBy, null);
});

test("a rule in the folder no one accepted converts as it is, with no ask: its own words replace nothing", async () => {
  const file = JSON.stringify(rule);
  const { door, row } = await setUp({ files: { "rules/stale/rule.json": file, "rules/stale/labels.json": JSON.stringify({ kind: "lines-rule-labels", version: 1, ...labels }), "sheets/data/answers.json": ANSWERS } });
  await door.openFolder();
  assert.equal(row("stale")?.state, "draft");
  assert.equal((await door.convert("rule:stale")).outcome, "done");
  assert.deepEqual([row("stale")?.state, row("stale")?.uncommitted], ["accepted", true]);
});

test("a folder that is not Lines' is refused in words, and Rules stays as the page was built", async () => {
  const { door, row } = await setUp({ files: { "src/a.ts": "" } });
  await door.openFolder();
  assert.match(door.now().folder?.says ?? "", /^That is not a Lines folder/);
  assert.equal(row("type")?.state, "accepted");
});

test("a folder granted before is read with no press; one whose grant ran out waits for a press", async () => {
  const at = madeUpFolder({ "rules/stale/rule.json": JSON.stringify(rule), "sheets/data/answers.json": ANSWERS });
  const granted = await setUp({ folder: folderOf(null, { kept: async () => at.dir }) });
  await until(() => granted.row("stale") !== undefined);
  assert.deepEqual([granted.door.now().folder, granted.row("stale")?.state], [null, "draft"]);
  const waits = await setUp({ folder: folderOf(null, { kept: async () => at.dir, open: async () => false }) });
  await until(() => waits.door.now().folder?.press === "Open my Lines folder");
  assert.equal(waits.door.now().folder?.press, "Open my Lines folder");
  await waits.door.openFolder();
  assert.deepEqual([waits.door.now().folder, waits.row("stale")?.state], [null, "draft"]);
});

test("the drafts from before move into Rules once, word for word, and what they were kept under is left as it was", async () => {
  const one = { ...rule, id: "stale-issues", question: "What best describes this issue's current status?", askOnly: ["stale"], wayOut: "stale" };
  const old = JSON.stringify([{ rule: { ...rule, id: "stale-issue" }, savedAt: "2026-12-10T00:55:35Z" }, { rule: one, savedAt: "2026-12-09T18:51:39Z" }]);
  const store = storeOf({ "wx.lines.rule-drafts.nate": old, "wx.lines.draft.nate": JSON.stringify({ shape: "rule", value: { ...rule, id: "on-the-stage" }, by: null, model: false, changed: true }) });
  const first = await setUp({ store });
  const drafts = () => first.door.now().items.filter((i) => i.state === "draft");
  assert.deepEqual(drafts().map((d) => d.rule.id), ["stale-issue", "stale-issues", "on-the-stage"]);
  assert.deepEqual(drafts()[1]?.rule, one);
  assert.equal(store.m.get("wx.lines.rule-drafts.nate"), old);
  // Removed once, one does not come back.
  first.door.remove(drafts()[1]?.key ?? "");
  const again = await setUp({ store });
  assert.deepEqual(again.door.now().items.filter((i) => i.state === "draft").map((d) => d.rule.id), ["stale-issue", "on-the-stage"]);
});

test("two tabs: a draft saved in one is not lost when the other saves", async () => {
  const store = storeOf();
  const a = await setUp({ store });
  const b = await setUp({ store });
  a.door.start({ ...rule, id: "from-a" }, labels);
  b.door.start({ ...rule, id: "from-b" }, labels);
  a.door.draftsElsewhere();
  assert.deepEqual(a.door.now().items.filter((i) => i.state === "draft").map((d) => d.rule.id), ["from-b", "from-a"]);
});

test("nothing is written in the folder until Convert is pressed: not by opening Rules, picking the folder, reading it again, or writing a draft", async () => {
  const { at, door } = await setUp();
  const before = JSON.stringify(at.files);
  await door.openFolder();
  await door.refresh();
  const key = door.start(rule, labels);
  door.save(key, { ...rule, question: "Pick again." }, labels);
  door.add("project", "shop");
  door.remove(key);
  assert.deepEqual([at.writes, at.made, JSON.stringify(at.files)], [[], [], before]);
});

/** A repo on GitHub, made up: `fails` is what the next reads throw, and `written` is what Convert put there. */
const repoOf = () => {
  const files: Record<string, string> = { "rules/type/rule.json": TYPE };
  const at = { fails: null as Error | null, written: [] as string[], reads: 0 };
  const host: Host = {
    place: {
      read: async () => {
        at.reads++;
        if (at.fails) throw at.fails;
        return { files: { ...files, ...(await yesesFor(...Object.entries(files).flatMap(([p, t]) => (p.endsWith("/rule.json") ? [t] : [])))) }, answers: null };
      },
      convert: async (d) => {
        at.written.push(d.rule.id);
        files[`rules/${d.rule.id}/rule.json`] = JSON.stringify({ ...d.rule, acceptedBy: "nate", acceptedAt: "2026-12-19T10:00:00.000Z" });
        return `${d.rule.id} is in Rules, accepted, and saved in nate/lines on GitHub.`;
      },
      press: async () => "",
    },
    line: (trouble) => ({ says: trouble ?? "", press: null }),
    pressed: async () => {},
  };
  return { host, files, at };
};
const onGitHub = async (host: Host, files: Record<string, string> = { "rules/type/rule.json": TYPE }) => {
  const door = rulesDoor({ built: await readRuleset({ ...files, ...(await yesesFor(TYPE)) }, null, "nate"), me: NATE, owner: "nate", store: storeOf(), host, drafter: "Nate, by hand" });
  await until(() => door.now().reading === false);
  return door;
};

test("Convert stops, and writes nothing, when the rules cannot be read just before it: one this page has not seen would be replaced and not asked about", async () => {
  const { host, files, at } = repoOf();
  const door = await onGitHub(host);
  // Someone else's stale is on the branch by now, and this page does not know.
  files["rules/stale/rule.json"] = JSON.stringify({ ...rule, question: "Another question.", acceptedBy: "nate", acceptedAt: "2026-12-19T09:00:00.000Z" });
  const key = door.start(rule, labels);
  for (const [fails, why] of [
    [new Error("GitHub answered 502"), "GitHub could not be read just now. Nothing changed. Press Convert again."],
    [new Error("GitHub could not be reached: the branch main"), "GitHub could not be read just now. Nothing changed. Press Convert again."],
    // GitHub is named only where the server names it.
    [new Error("This Lines could not reach its database. Read again in a minute"), "Your rules could not be read just now. Nothing changed. Press Convert again."],
    [new Error("Lines could not do that. Read again in a minute"), "Your rules could not be read just now. Nothing changed. Press Convert again."],
    [new Error("This Lines did not answer. Check that you are online, and try again."), "This Lines did not answer just now. Nothing changed. Press Convert again."],
    [new Refused("Your GitHub sign-in has ended. Sign in again."), "Your GitHub sign-in has ended. Sign in again. Nothing changed."],
  ] as const) {
    at.fails = fails;
    assert.deepEqual(await door.convert(key), { outcome: "refused", why });
  }
  assert.deepEqual(at.written, []);
  assert.ok(door.now().items.some((i) => i.key === key), "the draft is still here");
  // Read again, it asks first, as it always has.
  at.fails = null;
  assert.equal((await door.convert(key)).outcome, "asks");
  assert.deepEqual(at.written, []);
});

test("a read that is only slow changes nothing: Convert waits for it, and converts", async () => {
  const { host, at } = repoOf();
  const read = host.place.read;
  const slow: Host = { ...host, place: { ...host.place, read: () => new Promise((r) => setTimeout(r, 60)).then(read) } };
  const door = await onGitHub(slow);
  assert.deepEqual((await door.convert(door.start(rule, labels))).outcome, "done");
  assert.deepEqual(at.written, ["stale"]);
});

test("a folder that cannot be read stops Convert the same way", async () => {
  const { door, at } = await setUp();
  await door.openFolder();
  const before = at.writes.length;
  at.dir.getDirectoryHandle = async () => {
    throw new Error("The folder is gone.");
  };
  assert.deepEqual(await door.convert(door.start(rule, labels)), { outcome: "refused", why: "Your Lines folder could not be read just now. Nothing changed. Press Convert again." });
  assert.equal(at.writes.length, before);
});

test("Rules says when the read under way is over, and whether the rules could be read", async () => {
  const { host, at } = repoOf();
  const read = host.place.read;
  const slow: Host = { ...host, place: { ...host.place, read: () => new Promise((r) => setTimeout(r, 40)).then(read) } };
  const door = rulesDoor({ built: await readRuleset({}, null, "nate"), me: NATE, owner: "nate", store: storeOf(), host: slow, drafter: "Nate, by hand" });
  assert.deepEqual(door.now().items, [], "nothing read yet");
  assert.equal(await door.settled!(), true);
  assert.deepEqual(door.now().items.map((i) => i.rule.id), ["type"]);
  at.fails = new Error("GitHub answered 502");
  void door.refresh();
  assert.equal(await door.settled!(), false);
  at.fails = null;
  void door.refresh();
  assert.equal(await door.settled!(), true);
});

test("rules kept on a server are not known before the first read that works: Rules says so, and never that they are as last read", async () => {
  const { host, at } = repoOf();
  at.fails = new Error("GitHub answered 502");
  const door = rulesDoor({ built: await readRuleset({ "rules/type/rule.json": TYPE, ...(await yesesFor(TYPE)) }, null, "nate"), me: NATE, owner: "nate", store: storeOf(), host, drafter: "Nate, by hand" });
  let read = false;
  void door.everRead!().then(() => (read = true));
  assert.deepEqual([door.now().waits, door.now().items, door.rulesNow()], ["reading", [], null], "not even what it was built with");
  assert.equal(await door.settled!(), false);
  assert.deepEqual([door.now().waits, door.now().folder?.says, door.rulesNow(), read], ["unread", "GitHub answered 502. Lines could not read your rules. None of them shows here yet.", null, false]);
  // Read again, and it fails with no words of its own.
  at.fails = new Error("");
  const seen: unknown[] = [];
  const stop = door.listen(() => seen.push(door.now().waits));
  await door.refresh();
  stop();
  assert.deepEqual(seen, ["reading", "unread"]);
  assert.deepEqual([door.now().waits, door.now().folder?.says], ["unread", "Lines could not read your rules. None of them shows here yet."]);
  at.fails = null;
  await door.refresh();
  const readAt = door.rulesNow()?.readAt;
  assert.deepEqual([door.now().waits, door.now().items.map((i) => i.rule.id), typeof readAt, read], [null, ["type"], "string", true]);
  // From then on they are known, and a read that fails says they are as last read, with the time they were.
  at.fails = new Error("GitHub answered 502");
  await door.refresh();
  assert.deepEqual([door.now().waits, door.now().folder?.says, door.rulesNow()?.readAt], [null, "GitHub answered 502. These are your rules as last read.", readAt]);
});

test("a folder's rules are as the page was built until it is opened, and Rules says so, so nothing waits", async () => {
  const { door } = await setUp();
  assert.deepEqual([door.now().waits, door.rulesNow()?.readAt, door.everRead], [null, null, undefined]);
});
