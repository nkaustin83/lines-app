// The small decisions behind a race's screens: what counts as a typed yes, which models come first, and what a report says of an answer it
// is never sure of. Found while the steps of Nate's first two Phase H races were read against the screens, Dec 18: steps on a page help
// one person, and a stranger has only the screen.
import assert from "node:assert/strict";
import { test } from "node:test";

import { measuredFirst, neverSure, saysYes } from "./race.ts";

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
  assert.equal(neverSure(["p0"], null, true), "It is never sure of p0, at any score. At most, it answers p0 as likely.");
  assert.equal(neverSure(["p0", "p1"], null, true), "It is never sure of p0 and p1, at any score. At most, it answers p0 and p1 as likely.");
  assert.equal(neverSure(["p0"], null, false), "p0 only asks you, at any score: it never files it by itself.");
  assert.equal(neverSure(["p0", "unsure"], "unsure", false), "p0 only asks you, at any score: it never files it by itself.");
  for (const none of [undefined, []]) assert.equal(neverSure(none, null, true), null);
  assert.equal(neverSure(["unsure"], "unsure", true), null);
});
