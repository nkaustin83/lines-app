// The dock's draft lands in Rules, and an ask to accept never reaches a model.
import assert from "node:assert/strict";
import { test } from "node:test";

import type { Rule } from "@eve-lines/shapes";
import { ruleFromAgent } from "../agent/eve-draft.ts";
import { rulesThink } from "./dock.ts";

const ask = (words: string) => ({ words }) as never;
const none = new AbortController().signal;
const FIELDS = ruleFromAgent({ draft: { id: "stale", question: "Pick whether this GitHub issue is stale.", options: [{ id: "stale", sentence: "Old." }, { id: "not-stale", sentence: "New." }], wayOut: null } });
const setUp = (drafts: { needs: string | null }[] = []) => {
  const started: Rule[] = [];
  let asked = 0;
  const think = rulesThink({ eveSays: true, eve: async () => (asked++, { fields: FIELDS as never, advice: [] }), drafts: () => drafts as never, start: (r) => void started.push(r) });
  return { think, started, asked: () => asked };
};

test("a rule asked for in the dock lands in Rules, a draft no one accepted, and the dock says so", async () => {
  const { think, started } = setUp();
  assert.deepEqual(await think(ask("create a rule for stale issues"), none), {
    says: 'I drafted stale, a Sort. It is in Rules, a draft, and nothing changes until you press Convert. Think about this first. It says "stale", so a date may decide it. Code can read a date, with no model to race and no line to sign.',
  });
  assert.deepEqual(started.map((r) => [r.id, r.draftedBy, r.acceptedBy]), [["stale", "eve, a model, in the workbench", null]]);
});

test("an ask to accept is answered by code: no model is asked, and nothing is accepted", async () => {
  for (const words of ["accept all drafts", "Please accept all drafts", "Can you convert has-steps", "approve everything"]) {
    const { think, started, asked } = setUp([{ needs: null }, { needs: "it needs a project" }]);
    assert.deepEqual(await think(ask(words), none), { says: "Only your press of Convert accepts a rule, so I cannot. Rules holds 2 drafts, 1 ready to convert." });
    assert.deepEqual([asked(), started.length], [0, 0], words);
  }
});

test("a rule about accepting is still drafted", async () => {
  const { think, asked } = setUp();
  await think(ask("draft a rule that says whether to accept a pull request"), none);
  assert.equal(asked(), 1);
});

test("eve drafting nothing stays the dock's own words", async () => {
  const think = rulesThink({ eveSays: true, eve: async () => null, drafts: () => [], start: () => assert.fail("nothing to start") });
  assert.equal(await think(ask("hello"), none), null);
});

test("a drafted rule that gives pause says so in the dock, in Lines' own words, and one that does not says nothing more", async () => {
  const of = async (question: string) => {
    const fields = { ...FIELDS, id: "check", question, options: [{ id: "yes", sentence: "Yes." }, { id: "no", sentence: "No." }] };
    const think = rulesThink({ eveSays: true, eve: async () => ({ fields: fields as never, advice: [] }), drafts: () => [], start: () => {} });
    return ((await think(ask("a rule"), none)) as { says: string }).says;
  };
  assert.equal(await of("Pick whether this issue is stale."), "I drafted check, a Sort. It is in Rules, a draft, and nothing changes until you press Convert. Think about this first. It says \"stale\", so a date may decide it. Code can read a date, with no model to race and no line to sign.");
  assert.equal(await of("Pick whether this issue is polite."), "I drafted check, a Sort. It is in Rules, a draft, and nothing changes until you press Convert.");
});

test("eve's own words: in the dock as eve's, and with the draft, and neither when they are held back", async () => {
  for (const eveSays of [true, false]) {
    const kept: unknown[] = [];
    const think = rulesThink({ eveSays, eve: async () => ({ fields: { ...FIELDS, id: "check", question: "Pick whether this issue is polite.", options: [{ id: "yes", sentence: "Yes." }, { id: "no", sentence: "No." }] } as never, advice: ["Most issues are."] }), drafts: () => [], start: (_, advice) => void kept.push(advice) });
    const { says } = (await think(ask("a rule"), none)) as { says: string };
    assert.equal(says, `I drafted check, a Sort. It is in Rules, a draft, and nothing changes until you press Convert.${eveSays ? " eve says: Most issues are." : ""}`);
    assert.deepEqual(kept, [eveSays ? ["Most issues are."] : []]);
  }
});

