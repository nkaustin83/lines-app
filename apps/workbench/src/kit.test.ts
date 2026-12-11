// The mount's kit of checks, its half for plain Node, by the base's 0.5.0 note: with Lines' own parser, every shape the
// plug may draft has a surface, a draft that does not fit a rule is refused in the mount's plain words, and a draft of a
// shape with no surface is refused too. Empty is a pass.
import assert from "node:assert/strict";
import { test } from "node:test";

import { draftProblems } from "@wxbase/kit";

import { parseRuleDraft, RULE_WHAT } from "./drafts/rule-draft.ts";

test("the mount's kit: the rule draft", () => {
  assert.deepEqual(
    draftProblems({
      drafts: { rule: { what: RULE_WHAT, parse: parseRuleDraft } },
      shapes: ["rule"],
      misfits: [
        // One option is not a fixed choice.
        { shape: "rule", fields: { options: ["only one"] } },
        // Not a rule at all.
        { shape: "rule", fields: "a sentence a model wrote" },
        // A draft that says who accepted it: only Nate accepts, from a saved answer.
        { shape: "rule", fields: { acceptedBy: "someone" } },
      ],
    }),
    [],
  );
});
