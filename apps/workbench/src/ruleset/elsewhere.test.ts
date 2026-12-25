import assert from "node:assert/strict";
import { test } from "node:test";

import { askedElsewhere, ifKeptElsewhere, installOn, keptElsewhere, WHERE_ELSEWHERE } from "./elsewhere.ts";

const at = { kept: "dana/rules", own: "dana/lines" };

test("the setup page sends the App to this Lines' own repo for the rules, by its name where Vercel says it, and never to any repo a person likes", () => {
  const rest = ": the one Vercel made when you pressed Deploy, or the fork you deployed. Your rules are kept there, and Lines runs no others. Install it too on the repo whose issues the Brief reads. That may be the same one, or any other of yours.";
  assert.equal(installOn("dana/lines"), `Install the App on this Lines' own repo, dana/lines${rest}`);
  assert.equal(installOn(null), `Install the App on this Lines' own repo${rest}`);
});

test("every sentence for rules kept elsewhere says that nothing runs them, names both repos where it names any, and promises nothing", () => {
  for (const says of [keptElsewhere(at, true), keptElsewhere(at, false), ifKeptElsewhere(at)]) {
    assert.match(says, /dana\/rules/);
    assert.match(says, /this Lines runs only the rules in its own repo, dana\/lines/);
    assert.match(says, /neither the Brief nor an application/);
  }
  assert.match(WHERE_ELSEWHERE.brief, /^The Brief does not ask it/);
  assert.match(WHERE_ELSEWHERE.asked, /no application can ask it/);
  assert.ok(askedElsewhere(true).startsWith(askedElsewhere(false)));
});
