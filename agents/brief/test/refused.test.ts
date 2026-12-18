// A model call the Gateway refuses, said in words a stranger can act on: the orchestrator's call, dec17-refused-words.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import "./agent-imports.ts";
import type { CallLogEntry } from "@eve-lines/lane";

import { briefBlocks } from "../agent/lib/brief.ts";
import { failedWords, refusalOf, REFUSED, refusedWords, statusOf, UNANSWERED, watching, ZDR_REFUSED } from "../agent/lib/refused.ts";

const call = (outcome: CallLogEntry["outcome"], error?: string, zeroDataRetention = true) => ({ outcome, zeroDataRetention, ...(error === undefined ? {} : { error }) });

test("the words are the orchestrator's, word for word", () => {
  assert.equal(
    ZDR_REFUSED,
    "The model call was refused. Lines asks every model to keep nothing (zero data retention). On a Vercel Hobby team, that needs bought AI Gateway credit; free credit does not count. See Money: https://github.com/nkaustin83/lines-app#money",
  );
  assert.equal(REFUSED(429), "The model call was refused (429). Nothing was spent.");
  // The orchestrator's amendment: the lane's label in the slot, `<name> <status>`, and never the Gateway's message.
  assert.equal(REFUSED("GatewayRateLimitError 429"), "The model call was refused (GatewayRateLimitError 429). Nothing was spent.");
  assert.doesNotMatch(ZDR_REFUSED + REFUSED("GatewayError 400"), /\u2014/);
});

test("the README's Money heading is where the words send a stranger", () => {
  const readme = readFileSync(new URL("../../../README.md", import.meta.url), "utf8");
  assert.match(readme, /^#### Money$/m, "GitHub makes #money of it");
  assert.equal(readme.match(/^#+ Money$/gm)?.length, 1, "one heading, so #money is the one");
});

test("a timeout or a 5xx says the model did not answer, by the lane's label, the orchestrator's addition", () => {
  assert.equal(UNANSWERED("AI_APICallError 500"), "The model did not answer (AI_APICallError 500). Try again in a minute.");
  assert.equal(failedWords("AbortError", true), "The model did not answer (AbortError). Try again in a minute.");
  assert.equal(failedWords("GatewayInternalServerError 503", true), UNANSWERED("GatewayInternalServerError 503"));
  assert.equal(failedWords("GatewayInternalServerError 403", true), ZDR_REFUSED);
  assert.equal(failedWords("GatewayError 429", true), REFUSED("GatewayError 429"));
});

test("a 403 to a zero retention ask says what to do; any other refusal says its label; any other failure, nothing", () => {
  assert.equal(refusedWords("GatewayInternalServerError 403", true), ZDR_REFUSED);
  assert.equal(refusedWords("GatewayInternalServerError 403", false), REFUSED("GatewayInternalServerError 403"));
  assert.equal(refusedWords("GatewayError 402", true), "The model call was refused (GatewayError 402). Nothing was spent.");
  for (const error of ["AbortError", "AI_APICallError 500", null, undefined]) assert.equal(refusedWords(error, true), null, String(error));
});

test("a refusal's status is read from the lane's label, `<name> <status>`: a 4xx alone", () => {
  assert.equal(statusOf("GatewayInternalServerError 403"), 403);
  assert.equal(statusOf("GatewayError 402"), 402);
  assert.equal(statusOf("AI_APICallError 500"), null, "the Gateway's own fault is no refusal");
  assert.equal(statusOf("AbortError"), null);
  assert.equal(statusOf("TimeoutError 12345"), null);
  assert.equal(statusOf(null), null);
  assert.equal(statusOf(undefined), null);
});

test("a run's calls: the zero retention words first, else the first refused, else nothing", () => {
  assert.equal(refusalOf([]), null);
  assert.equal(refusalOf([call("answered"), call("missing"), call("error", "AbortError"), call("error", "AI_APICallError 503")]), null);
  assert.equal(refusalOf([call("error", "GatewayError 429"), call("error", "GatewayError 403")]), ZDR_REFUSED);
  assert.equal(refusalOf([call("error", "GatewayError 429"), call("error", "GatewayError 403", false)]), REFUSED("GatewayError 429"));
  assert.equal(refusalOf([call("answered", "GatewayError 403")]), null, "only a failed call counts");
});

test("watching hands each logged call on, and leaves the store as it was, private fields and all", async () => {
  class Kept {
    readonly #calls: CallLogEntry[] = [];
    logCall(entry: CallLogEntry) {
      this.#calls.push(entry);
    }
    count() {
      return this.#calls.length;
    }
  }
  const seen: CallLogEntry[] = [];
  const store = watching(new Kept(), (entry) => seen.push(entry));
  const entry = { at: "2026-12-17T00:00:00Z", rule: "type", requestedModel: "m", answeredModel: null, inputTokens: null, outputTokens: null, costUsd: null, ms: 1, zeroDataRetention: true, outcome: "error", error: "GatewayError 403" } as CallLogEntry;
  await store.logCall(entry);
  assert.deepEqual(seen, [entry]);
  assert.equal(store.count(), 1);
});

test("the Brief says a refused call under its head, and nothing when none was", () => {
  const blocks = briefBlocks("made-up/sandbox", [], { refused: ZDR_REFUSED }).blocks as any[];
  assert.deepEqual(blocks[1], { type: "context", elements: [{ type: "mrkdwn", text: ZDR_REFUSED }] });
  for (const refused of [undefined, null]) {
    const plain = briefBlocks("made-up/sandbox", [], { refused }).blocks as any[];
    assert.ok(!JSON.stringify(plain).includes("was refused"), String(refused));
  }
});

test("the Brief, by a mention and by the morning, and the try, each say what their calls were refused", () => {
  const read = (file: string) => readFileSync(new URL(`../agent/lib/${file}`, import.meta.url), "utf8");
  assert.match(read("morning.ts"), /const store = watching\(await theStore\(\), seen\);/);
  assert.match(read("post.ts"), /morningBrief\(new Date\(\), \(entry\) => calls\.push\(entry\)\)/);
  assert.match(read("post.ts"), /refused: modelRefused/);
  assert.match(read("try.ts"), /watching\(logOnly\(await theStore\(\)\), \(entry\) => calls\.push\(entry\)\)/);
});

test("the workbench's copy says the same words, by the same names, as the two lanes agreed", (t) => {
  let theirs: string;
  try {
    theirs = readFileSync(new URL("../../../apps/workbench/src/refused.ts", import.meta.url), "utf8");
  } catch {
    // Until the workbench's copy is on the tip. Its own test reads this file the same way.
    t.skip("apps/workbench/src/refused.ts is not on this tip yet");
    return;
  }
  assert.match(theirs, /^export const ZDR_REFUSED\b/m);
  assert.match(theirs, /^export const REFUSED\b/m);
  assert.match(theirs, /^export const UNANSWERED\b/m);
  assert.ok(theirs.includes("`The model did not answer (${status}). Try again in a minute.`"), "UNANSWERED differs");
  assert.ok(theirs.includes(JSON.stringify(ZDR_REFUSED)), "ZDR_REFUSED differs");
  assert.ok(theirs.includes("`The model call was refused (${status}). Nothing was spent.`"), "REFUSED differs");
  const ours = readFileSync(new URL("../agent/lib/refused.ts", import.meta.url), "utf8");
  assert.ok(ours.includes("`The model call was refused (${status}). Nothing was spent.`"));
  assert.ok(ours.includes("`The model did not answer (${status}). Try again in a minute.`"));
});
