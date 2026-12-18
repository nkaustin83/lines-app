// The one call to a decision model, when it fails: by name and the status of its last try, never its message.
import assert from "node:assert/strict";
import { test } from "node:test";
import { APICallError, RetryError } from "ai";
import { Experimental_DecisionMockModelV4 } from "ai/test";

import { askModel } from "../src/index.ts";
import { errorLabel } from "../src/ask.ts";

const job = { instructions: "Made up.", options: { bug: "A made-up bug.", docs: "Made-up docs." } };
const state = { title: "Made up", body: "Made up." } as never;
const refused = (statusCode: number) =>
  new APICallError({
    message: "the words that were sent",
    url: "https://made-up.example/v1",
    requestBodyValues: { said: "the words that were sent" },
    statusCode,
    // So the one try again waits a moment, not seconds.
    responseHeaders: { "retry-after-ms": "1" },
  });

test("a rate limit tried again reads AI_RetryError 429, by its last try, and says none of what was sent", async () => {
  let tries = 0;
  const model = new Experimental_DecisionMockModelV4({
    modelId: "m/1",
    doDecide: async () => {
      tries++;
      throw refused(429);
    },
  });
  const got = await askModel({ job, state, model, zeroDataRetention: true });
  assert.equal(tries, 2);
  assert.equal(got.error, "AI_RetryError 429");
  assert.doesNotMatch(JSON.stringify(got), /words that were sent/);
});

test("a refusal not tried again keeps its own name and status", async () => {
  const model = new Experimental_DecisionMockModelV4({
    modelId: "m/1",
    doDecide: async () => {
      throw refused(400);
    },
  });
  const got = await askModel({ job, state, model, zeroDataRetention: true });
  assert.equal(got.error, "AI_APICallError 400");
});

test("the label takes the last try's status, so a 429 after a 503 reads 429", () => {
  const retry = new RetryError({ message: "the words that were sent", reason: "maxRetriesExceeded", errors: [refused(503), refused(429)] });
  assert.equal(errorLabel(retry), "AI_RetryError 429");
  assert.equal(errorLabel(new RetryError({ message: "x", reason: "maxRetriesExceeded", errors: [new Error("no status")] })), "AI_RetryError");
  assert.equal(errorLabel("not an error"), "unknown");
});
