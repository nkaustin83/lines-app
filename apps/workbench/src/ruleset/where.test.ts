// New rule's start, where a rule runs, and what Rules says while Lines updates, through the door Rules has on the web.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { parseRule } from "@eve-lines/shapes";

import { yesesFor } from "./made-up-folder.ts";
import { Refused } from "./place.ts";
import { readRuleset } from "./read.ts";
import { rulesDoor } from "./rules-door.ts";
import { RACE_WAITS_MS } from "./live.ts";

const FLAG = JSON.stringify({ ...parseRule({ ...JSON.parse(readFileSync(new URL("../../../../packages/shapes/examples/rule.flag.made-up.json", import.meta.url), "utf8")), madeUp: undefined }), id: "is-large", acceptedBy: "ana", acceptedAt: "2026-12-18T08:00:00.000Z" });
const store = () => {
  const kept: Record<string, string> = {};
  return { getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => void (kept[k] = v) };
};
async function setUp({ who = "ana", outbox = false, refuses = false } = {}) {
  const files: Record<string, string> = {
    "rules/is-large/rule.json": FLAG,
    "rules/is-large/labels.json": JSON.stringify({ kind: "lines-rule-labels", version: 1, project: "shop", workflow: "orders", type: "label", runs: "asked", tags: [] }),
    "rules/brief.json": JSON.stringify({ kind: "lines-brief", version: 1, project: "shop", workflow: "orders" }),
    ...(await yesesFor(FLAG)),
  };
  let behind: string[] = [];
  const waits: (() => void)[] = [];
  const asked: string[] = [];
  const door = rulesDoor({
    built: await readRuleset({}, null, "ana"),
    me: { kind: "person", id: who, name: who },
    owner: "ana",
    store: store(),
    drafter: "ana, by hand",
    wait: () => new Promise((r) => void waits.push(r)),
    host: {
      line: () => ({ says: "", press: null }),
      pressed: async () => {},
      behind: async () => behind,
      place: {
        read: async () => ({ files, answers: null, behind }),
        convert: async () => "",
        press: async () => "",
        async where(id, to) {
          if (refuses) throw new Refused("The rules changed since you looked. Nothing changed.");
          asked.push(`${id} ${to}`);
          const { runs: _, ...l } = JSON.parse(files["rules/is-large/labels.json"]!);
          files["rules/is-large/labels.json"] = JSON.stringify(to === "asked" ? { ...l, runs: "asked" } : l);
          behind = ["is-large"];
          return `${id} runs ${to}.`;
        },
      },
    },
    ...(outbox ? { outbox: async () => null } : {}),
  });
  await door.refresh();
  const item = () => door.now().items.find((i) => i.key === "rule:is-large")!;
  const tick = async (now: string[]) => {
    behind = now;
    waits.shift()?.();
    for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
  };
  return { door, item, tick, asked };
}

test("New rule starts a blank of the type picked, where it was said to run, and one nothing was written in is used again", async () => {
  const { door } = await setUp();
  const key = door.write!("flag", "brief");
  const draft = () => door.now().items.find((i) => i.key === key)!;
  assert.deepEqual([draft().rule.form, draft().labels], ["flag", { project: "shop", workflow: "orders", type: "label", tags: [] }]);
  assert.equal(door.write!("rate", "asked"), key, "the same blank one");
  assert.deepEqual([draft().rule.form, draft().rule.options.length, draft().labels.runs], ["rate", 3, "asked"]);
  assert.equal(door.write!("sort", "asked"), key);
  assert.equal(Object.hasOwn(draft().rule, "form"), false);
});

test("where a rule runs is changed for the owner, and it stays accepted; Rules says Lines is updating, then that it is live", async () => {
  const { door, item, tick, asked } = await setUp();
  assert.deepEqual([item().state, item().labels.runs, item().live], ["accepted", "asked", undefined]);
  assert.deepEqual(await door.where!("rule:is-large", "brief"), { outcome: "done", says: "is-large runs brief." });
  assert.deepEqual([asked, item().state, item().labels.runs, item().live?.at], [["is-large brief"], "accepted", undefined, "updating"]);
  assert.ok(Date.now() - item().live!.since < RACE_WAITS_MS);
  await tick(["is-large"]);
  assert.equal(item().live?.at, "updating");
  await tick([]);
  assert.equal(item().live?.at, "live");
});

test("a draft runs nowhere, one who sends drafts to the owner has no such press, and a refusal says why", async () => {
  const { door } = await setUp();
  assert.match(JSON.stringify(await door.where!(door.write!("flag", "brief"), "asked")), /Only an accepted rule runs anywhere/);
  assert.equal((await setUp({ who: "bo", outbox: true })).door.where, undefined);
  assert.match(JSON.stringify(await (await setUp({ who: "bo" })).door.where!("rule:is-large", "brief")), /Only Lines' owner/);
  const no = await setUp({ refuses: true });
  assert.deepEqual(await no.door.where!("rule:is-large", "brief"), { outcome: "refused", why: "The rules changed since you looked. Nothing changed." });
});
