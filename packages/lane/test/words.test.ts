// The one call that answers in words, the chat's, on a mock model: zero retention and no training always, one try, no tools,
// and it never throws or says what was sent.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MockLanguageModelV4 } from "ai/test";

import { askWords } from "../src/index.ts";

const usage = { inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 20, text: 20, reasoning: undefined } };
const schema = { type: "object", additionalProperties: false, required: ["says"], properties: { says: { type: "string" } } };
const of = { instructions: "Made up.", messages: [{ role: "user" as const, content: "Made up." }], schema, maxOutputTokens: 100 };
type Call = { providerOptions?: unknown; tools?: unknown };

function model(answer: () => Promise<string>) {
  const calls: Call[] = [];
  const m = new MockLanguageModelV4({
    doGenerate: (async (o: Call) => {
      calls.push(o);
      return { content: [{ type: "text", text: await answer() }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [], providerMetadata: { gateway: { cost: "0.0004" } } };
    }) as never,
  });
  return { m, calls };
}

test("it answers in the shape, with its bill, zero retention and no training, and no tools", async () => {
  const { m, calls } = model(async () => '{"says":"Made up."}');
  const got = await askWords({ ...of, model: m });
  assert.deepEqual({ ...got, ms: 0 }, { value: { says: "Made up." }, costUsd: 0.0004, inputTokens: 10, outputTokens: 20, ms: 0, error: null });
  assert.deepEqual(calls[0]?.providerOptions, { gateway: { zeroDataRetention: true, disallowPromptTraining: true } });
  assert.equal(calls[0]?.tools, undefined);
});

test("out of shape, it says so by name, with what it used, and gives no value", async () => {
  const got = await askWords({ ...of, model: model(async () => "not json").m });
  assert.equal(got.value, null);
  assert.equal(typeof got.error, "string");
  assert.equal(got.outputTokens, 20);
});

test("a failed call is asked once, never throws, and says none of what was sent", async () => {
  let tries = 0;
  const got = await askWords({
    ...of,
    model: model(async () => {
      tries++;
      throw Object.assign(new Error("the words that were sent"), { name: "APICallError", statusCode: 429 });
    }).m,
  });
  assert.equal(tries, 1);
  assert.equal(got.error, "APICallError 429");
  assert.doesNotMatch(JSON.stringify(got), /words that were sent/);
});
