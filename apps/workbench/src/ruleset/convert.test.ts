// Convert: one press, Nate's alone, that asks before it replaces a rule.
import assert from "node:assert/strict";
import { test } from "node:test";

import priority from "../../../../rules/priority/rule.json" with { type: "json" };
import { parseRule } from "@eve-lines/shapes";
import { converter, needsOf } from "./convert.ts";

const rule = { ...parseRule(priority), id: "shop-priority", acceptedBy: null, acceptedAt: null };
const labels = { project: "shop", workflow: "orders", type: "label", tags: [] };
const nate = { kind: "person", id: "nate", name: "Nate" } as const;
const setUp = (over: string | null = null) => {
  const wrote: string[] = [];
  const held = { words: over };
  let at = 1000;
  const convert = converter({ owner: "nate", holds: () => held.words, write: async (d, when) => (wrote.push(`${d.rule.id} ${when}`), "Done."), now: () => "T", clock: () => at });
  return { convert, wrote, held, wait: (ms: number) => (at += ms) };
};

test("one press converts", async () => {
  const { convert, wrote } = setUp();
  assert.deepEqual(await convert({ rule, labels }, nate), { outcome: "done", says: "Done." });
  assert.deepEqual(wrote, ["shop-priority T"]);
});

test("only Nate's press: another person, an agent, or no owner converts nothing", async () => {
  const { convert, wrote } = setUp();
  assert.equal((await convert({ rule, labels }, { ...nate, id: "ana" })).outcome, "refused");
  assert.equal((await convert({ rule, labels }, { kind: "agent", name: "eve" } as never)).outcome, "refused");
  assert.equal((await converter({ owner: undefined, holds: () => null, write: async () => "x" })({ rule, labels }, nate)).outcome, "refused");
  assert.deepEqual(wrote, []);
});

test("a rule that does not fit, or has no project, workflow, or type, is refused in words", async () => {
  const { convert, wrote } = setUp();
  assert.deepEqual(await convert({ rule: { ...rule, question: "" }, labels }, nate), { outcome: "refused", why: "It is not ready: the question is empty. Nothing changed." });
  assert.equal(needsOf(rule, { ...labels, project: null }), "it needs a project");
  assert.equal(needsOf(rule, { ...labels, workflow: null }), "it needs a workflow");
  assert.equal(needsOf(rule, { ...labels, type: null }), "it needs a rule type");
  assert.equal(needsOf(rule, labels), null);
  assert.deepEqual(wrote, []);
});

test("over a rule already in Rules it asks first, and the next press is the yes", async () => {
  const { convert, wrote, wait } = setUp("old words");
  assert.equal((await convert({ rule, labels }, nate)).outcome, "asks");
  wait(600);
  assert.equal((await convert({ rule, labels }, nate)).outcome, "done");
  assert.equal(wrote.length, 1);
});

test("a yes within half a second of the ask asks again", async () => {
  const { convert, wrote, wait } = setUp("old words");
  await convert({ rule, labels }, nate);
  wait(17);
  const got = await convert({ rule, labels }, nate);
  assert.ok(got.outcome === "asks" && got.says.startsWith("That press came within half a second"));
  assert.deepEqual(wrote, []);
});

test("a change to either rule after the ask asks again", async () => {
  const { convert, wrote, held, wait } = setUp("old words");
  await convert({ rule, labels }, nate);
  wait(600);
  assert.equal((await convert({ rule: { ...rule, question: "Pick another." }, labels }, nate)).outcome, "asks");
  wait(600);
  held.words = "words changed under it";
  assert.equal((await convert({ rule: { ...rule, question: "Pick another." }, labels }, nate)).outcome, "asks");
  assert.deepEqual(wrote, []);
});

test("a press while the first write runs writes nothing, and the next one after it may", async () => {
  const wrote: string[] = [];
  let finish = () => {};
  const convert = converter({ owner: "nate", holds: () => null, write: (d) => new Promise((done) => ((finish = () => done("Done.")), wrote.push(d.rule.id))) });
  const first = convert({ rule, labels }, nate);
  // Held against a moment, so a Convert with no busy mark fails here and never hangs.
  const second = await Promise.race([convert({ rule, labels }, nate), new Promise((late) => setTimeout(late, 200, "still writing"))]);
  assert.deepEqual(second, { outcome: "refused", why: "Lines is still working on the last press. This one did nothing." });
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(wrote, ["shop-priority"]);
  finish();
  assert.equal((await first).outcome, "done");
  const third = convert({ rule, labels }, nate);
  await new Promise((r) => setTimeout(r, 5));
  finish();
  assert.equal((await third).outcome, "done");
  assert.deepEqual(wrote, ["shop-priority", "shop-priority"]);
});

test("a write that fails is said, and the next press still works", async () => {
  let fails = true;
  const convert = converter({ owner: "nate", holds: () => null, write: async () => { if (fails) throw new Error("the folder said no"); return "Done."; } });
  assert.deepEqual(await convert({ rule, labels }, nate), { outcome: "refused", why: "It could not be written: the folder said no. Look in Rules before you press Convert again." });
  fails = false;
  assert.equal((await convert({ rule, labels }, nate)).outcome, "done");
});
