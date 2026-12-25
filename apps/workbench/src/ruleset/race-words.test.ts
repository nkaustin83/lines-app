// The small decisions behind a race's screens: what counts as a typed yes, which models come first, and what a report says of an answer it
// is never sure of. Found while the steps of Nate's first two Phase H races were read against the screens, Dec 18: steps on a page help
// one person, and a stranger has only the screen.
import assert from "node:assert/strict";
import { test } from "node:test";

import { lostWords, measuredFirst, neverSure, type Race, saysYes, spentWords } from "./race.ts";

test("a typed yes is a yes in any letters, with any space around it, and nothing else is", () => {
  for (const yes of ["yes", "Yes", "YES", " yes", "yes ", "\tYes\n"]) assert.equal(saysYes(yes), true, JSON.stringify(yes));
  for (const not of ["", " ", "y", "no", "yes please", "y es", "yess", "0.1"]) assert.equal(saysYes(not), false, JSON.stringify(not));
});

test("the models another rule was measured on come first, and the rest keep their order", () => {
  const models = ["a/one", "b/two", "c/three", "d/four"].map((id) => ({ id }));
  const ids = (measured?: readonly string[]) => measuredFirst(models, measured).map((m) => m.id);
  assert.deepEqual(ids(["c/three"]), ["c/three", "a/one", "b/two", "d/four"]);
  assert.deepEqual(ids(["d/four", "b/two"]), ["b/two", "d/four", "a/one", "c/three"]);
  // One the gateway lists no more is not made up, and with none known nothing moves.
  for (const none of [undefined, [], ["gone/model"]]) assert.deepEqual(ids(none), models.map((m) => m.id));
});

test("a report says which answers it is never sure of, true for where the rule runs, and leaves out its way out", () => {
  assert.equal(neverSure(["p0"], null, { mine: true, asked: true }), "It is never sure of p0, at any score. At most, it answers p0 as likely.");
  assert.equal(neverSure(["p0", "p1"], null, { mine: true, asked: true }), "It is never sure of p0 and p1, at any score. At most, it answers p0 and p1 as likely.");
  assert.equal(neverSure(["p0"], null, { mine: true, asked: false }), "p0 only asks you, at any score: it never files it by itself.");
  assert.equal(neverSure(["p0", "unsure"], "unsure", { mine: true, asked: false }), "p0 only asks you, at any score: it never files it by itself.");
  for (const none of [undefined, []]) assert.equal(neverSure(none, null, { mine: true, asked: true }), null);
  assert.equal(neverSure(["unsure"], "unsure", { mine: true, asked: true }), null);
});

const race = (more: object) => ({ id: "r", rule: "is-bug", by: "7", startedAt: "", endedAt: "", why: null, run: null, ...more }) as Race;
const went = (spentUsd: number) => ({ calls: 200, back: 90, spentUsd, capUsd: 0.05, models: [] });

test("what a race cost is said as sure only where every call came back with its bill", () => {
  const model = { failed: 0 };
  for (const [of, says] of [
    [{ spentUsd: 0.012, models: [model] }, "1.2 cents"],
    [{ spentUsd: 0, models: [model] }, "nothing"],
    [{ spentUsd: 0.012, unbilled: 0, models: [model, { failed: 1 }] }, "1.2 cents or more"],
    [{ spentUsd: 0.012, unbilled: 2, models: [model] }, "1.2 cents or more"],
    [{ spentUsd: 0.012, models: [{ ...model, unbilled: 1 }] }, "1.2 cents or more"],
    [{ spentUsd: 0, models: [{ failed: 3 }] }, "not known"],
    // The Gateway said no before any model was asked, so it cost nothing. One that timed out, or was tried again, may have cost.
    [{ spentUsd: 0, models: [{ failed: 3, refused: 3 }] }, "nothing"],
    [{ spentUsd: 0, models: [{ failed: 3, refused: 2, unbilled: 1 }] }, "not known"],
    [{ spentUsd: 0, models: [{ failed: 1, why: "No call answered: GatewayInternalServerError 403." }] }, "nothing"],
    [{ spentUsd: 0, models: [{ failed: 2, why: "No call answered: GatewayInternalServerError 403." }] }, "not known"],
    ...["GatewayTimeoutError", "GatewayInternalServerError 500", "GatewayError 408", "RetryError 429"].map((e) => [{ spentUsd: 0, models: [{ failed: 1, why: `No call answered: ${e}.` }] }, "not known"] as const),
  ] as const) assert.equal(spentWords(of), says, JSON.stringify(of));
});

test("a race with nothing to show says why, that racing again costs again, and what it spent as far as that is known", () => {
  assert.deepEqual(lostWords(race({ why: "It was cut off.", progress: went(0.0018) })), { why: "It was cut off. What it found is not kept. It spent 0.18 cents or more. Racing again costs again.", called: true });
  assert.deepEqual(lostWords(race({ why: "It was cut off.", progress: went(0) })), { why: "It was cut off. What it found is not kept. What it spent is not known. Racing again costs again.", called: true });
  assert.match(lostWords(race({})).why, /^It ended\. What it found is not kept\./);
  // Where nothing was called, that is all there is to say.
  const never = "It did not begin, since this Lines could not reach its database. Nothing was called.";
  assert.deepEqual(lostWords(race({ why: never })), { why: never, called: false });
});
