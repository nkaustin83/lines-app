// Each decision model's live answer, captured by scripts/probe.mjs on made-up text, and read by the lane's adapter.
// If a vendor moves a field, this fails, and the race does not read a guessed path as missing.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { readChoice, readCost } from "../src/index.ts";

const { shapes } = JSON.parse(readFileSync(new URL("./fixtures/decision-shapes.json", import.meta.url), "utf8")) as {
  shapes: Record<string, { modelId: string; answers: Record<string, never>; providerMetadata: unknown; flags: { zeroDataRetention: boolean } }>;
};

for (const id of ["typesafe-ai/jev-1.14.0", "openai/gpt-6-luna-decisions", "google/gemini-decision-1"]) {
  test(`${id}: the adapter reads the pick, its probability, the confidence, and the cost from the live shape`, () => {
    const s = shapes[id];
    assert.ok(s, `the probe captured ${id}`);
    assert.equal(s.modelId, id, "the response names the model asked for");
    const r = readChoice(s.answers.type, s.providerMetadata, s.modelId, "type");
    assert.ok(r.pick && ["bug", "enhancement", "registry-request"].includes(r.pick));
    assert.equal(typeof r.probability, "number");
    assert.equal(r.ranked.length, 3, "a full distribution came back");
    assert.equal(r.ranked[0], r.pick);
    assert.deepEqual(Object.keys(r.probabilities).sort(), ["bug", "enhancement", "registry-request"], "each option's own number, for the short list");
    assert.equal(r.probabilities[r.pick!], r.probability);
    assert.equal(typeof r.confidence, "number", "the vendor's confidence is read, not missing");
    assert.equal(typeof readCost(s.providerMetadata), "number");
  });
}

test("zero retention was on for the two models that can take it, and off only for Gemini", () => {
  assert.equal(shapes["typesafe-ai/jev-1.14.0"]?.flags.zeroDataRetention, true);
  assert.equal(shapes["openai/gpt-6-luna-decisions"]?.flags.zeroDataRetention, true);
  assert.equal(shapes["google/gemini-decision-1"]?.flags.zeroDataRetention, false);
});
