import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { inWords, REFUSED, refusedWords, UNANSWERED, ZDR_REFUSED } from "./refused.ts";

test("the words are the orchestrator's, dec17-refused-words, word for word", () => {
  assert.equal(
    ZDR_REFUSED,
    "The model call was refused. Lines asks every model to keep nothing (zero data retention). On a Vercel Hobby team, that needs bought AI Gateway credit; free credit does not count. See Money: https://github.com/nkaustin83/lines-app#money",
  );
  assert.equal(REFUSED("GatewayRateLimitError 429"), "The model call was refused (GatewayRateLimitError 429). Nothing was spent.");
  assert.equal(UNANSWERED("GatewayInternalServerError 502"), "The model did not answer (GatewayInternalServerError 502). Try again in a minute.");
});

test("a 403 says what zero data retention needs, with the link; any other names the lane's label, and nothing a call sent", () => {
  assert.equal(refusedWords("GatewayInternalServerError", 403), ZDR_REFUSED);
  assert.equal(refusedWords("GatewayRateLimitError", 429), "The model call was refused (GatewayRateLimitError 429). Nothing was spent.");
  assert.equal(refusedWords.length, 2);
});

test("a race's why says the refusal in words, and other words are as they were", () => {
  const label = ["Gateway", "InternalServerError"].join("") + " 403";
  const said = inWords(`No call answered: ${label}.`);
  assert.equal(said, `No call answered. ${ZDR_REFUSED}`);
  assert.doesNotMatch(String(said), /Error/);
  assert.equal(inWords(`That race proposes no lines for a/b. No call answered: GatewayRateLimitError 429.`), "That race proposes no lines for a/b. No call answered. The model call was refused (GatewayRateLimitError 429). Nothing was spent.");
  assert.equal(inWords("It was asked 3 of 10 cases before the race stopped."), "It was asked 3 of 10 cases before the race stopped.");
  assert.equal(inWords("No call answered: TypeError."), "No call answered: TypeError.");
  // Only a 4xx is a refusal, as the runs lane counts it. A 5xx, or a timeout, is a model that did not answer.
  assert.equal(inWords("No call answered: GatewayInternalServerError 500."), "No call answered. The model did not answer (GatewayInternalServerError 500). Try again in a minute.");
  assert.equal(inWords("No call answered: TimeoutError."), "No call answered. The model did not answer (TimeoutError). Try again in a minute.");
  assert.equal(inWords("No call answered: GatewayTimeoutError 504."), "No call answered. The model did not answer (GatewayTimeoutError 504). Try again in a minute.");
  assert.equal(inWords(null), null);
});

// The runs lane keeps the same words in agents/brief, by the same names, agreed Dec 17. Each lane's test reads the other's file.
const BRIEF = new URL("../../../agents/brief/agent/lib/refused.ts", import.meta.url);
test("the Brief's copy says the same, word for word", { skip: existsSync(BRIEF) ? false : "agents/brief/agent/lib/refused.ts is not here yet" }, () => {
  const theirs = readFileSync(BRIEF, "utf8");
  assert.ok(theirs.includes(JSON.stringify(ZDR_REFUSED)), "ZDR_REFUSED differs from the Brief's");
  assert.match(theirs, /export const ZDR_REFUSED\b/);
  assert.match(theirs, /export const REFUSED\b/);
  assert.ok(theirs.includes("`The model call was refused (${status}). Nothing was spent.`"), "REFUSED differs from the Brief's");
  assert.match(theirs, /export const UNANSWERED\b/);
  assert.ok(theirs.includes("`The model did not answer (${status}). Try again in a minute.`"), "UNANSWERED differs from the Brief's");
});
