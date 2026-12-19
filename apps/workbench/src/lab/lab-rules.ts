// What the lab's Rules shows: the four real rules, with the labels Nate picked on wb-first-labels, and made-up rules, each marked made
// up, so the sections, the filter, and every state can be seen. Nothing here is Lines' own data.
import type { Rule } from "@eve-lines/shapes";

import type { RuleState } from "../ruleset/ruleset.ts";
import { type BriefAt, FIRST_TYPES, type Labels, type Lists, type SignedLine } from "../ruleset/ruleset.ts";
import type { RulesetDraft } from "../ruleset/drafts.ts";

/** Nate's picks: on wb-first-labels, "Project eve, workflow new-issues, with the tags github and triage.", and wb-rule-type. */
export const LAB_LABELS: Readonly<Record<string, Labels>> = {
  area: { project: "eve", workflow: "new-issues", type: "label", tags: ["github", "triage"] },
  priority: { project: "eve", workflow: "new-issues", type: "label", tags: ["github", "triage"] },
  type: { project: "eve", workflow: "new-issues", type: "label", tags: ["github", "triage"] },
  "has-proof": { project: "eve", workflow: "new-issues", type: "mark", tags: ["github", "triage"] },
  "is-bug": { project: "eve", workflow: "new-issues", type: "label", runs: "asked", tags: ["github", "triage"] },
  urgency: { project: "eve", workflow: "new-issues", type: "label", runs: "asked", tags: ["github", "triage"] },
};
/** What the Brief runs, for the lab. */
export const LAB_BRIEF: BriefAt = { project: "eve", workflow: "new-issues" };
export const LAB_LISTS: Lists = { project: ["eve", "made-up-shop"], workflow: ["new-issues", "orders", "support"], type: [...FIRST_TYPES] };

const rule = (id: string, question: string, options: Rule["options"], more: Partial<Rule> = {}): Rule => ({
  kind: "lines-rule",
  version: 1,
  id,
  question,
  options,
  wayOut: null,
  floor: "ask",
  undo: true,
  outsideEffect: false,
  askOnly: [],
  draftedBy: "The lab, made up",
  acceptedBy: null,
  acceptedAt: null,
  ...more,
});

export const LAB_RULES: readonly { rule: Rule; labels: Labels; state: RuleState; fileLine: boolean; signedLines?: readonly SignedLine[] }[] = [
  {
    rule: rule(
      "made-up-shop-queue",
      "Pick the team this made-up message goes to.",
      [
        { id: "returns", sentence: "It asks to send something back." },
        { id: "billing", sentence: "It is about a charge." },
        { id: "someone", sentence: "A person should read it." },
      ],
      { wayOut: "someone", askOnly: ["someone"], madeUp: true },
    ),
    labels: { project: "made-up-shop", workflow: "support", type: "route", tags: ["triage"] },
    state: "accepted",
    fileLine: false,
  },
  {
    rule: rule("made-up-shop-late", "Pick whether this made-up order is late.", [{ id: "late", sentence: "It is past its day." }, { id: "not-late", sentence: "It is on time." }], { floor: "skip", madeUp: true }),
    labels: { project: "made-up-shop", workflow: "orders", type: "mark", tags: [] },
    state: "signed",
    fileLine: true,
  },
  // One of each of the other two types, so a look at the lab shows all three: a Flag signed on one side, and a Rate.
  {
    rule: rule(
      "made-up-shop-refund",
      "Does this made-up message ask for money back?",
      [
        { id: "yes", sentence: "It asks for a refund, in any words." },
        { id: "no", sentence: "It asks for something else, or for nothing." },
      ],
      { form: "flag", madeUp: true },
    ),
    labels: { project: "made-up-shop", workflow: "support", type: "label", runs: "asked", tags: [] },
    state: "signed",
    fileLine: true,
    signedLines: [{ model: "made-up/model-1", answer: "yes", call: 0.7, file: 0.92 }],
  },
  {
    rule: rule(
      "made-up-shop-anger",
      "How upset is the person who wrote this made-up message?",
      [
        { id: "calm", sentence: "They ask, with no sign of being upset." },
        { id: "annoyed", sentence: "They say it is a bother, or the second time." },
        { id: "angry", sentence: "They threaten to leave, or say so in strong words." },
      ],
      { form: "rate", madeUp: true },
    ),
    labels: { project: "made-up-shop", workflow: "support", type: "label", runs: "asked", tags: [] },
    state: "accepted",
    fileLine: false,
  },
];

/** A draft that is ready: one press of Convert and it is a rule. */
export const LAB_DRAFTS: readonly RulesetDraft[] = [
  {
    key: "has-steps",
    rule: rule(
      "has-steps",
      "Pick whether this GitHub issue gives steps that show the problem again.",
      [
        { id: "has-steps", sentence: "The issue gives steps a person could follow." },
        { id: "no-steps", sentence: "The issue gives no steps, or not enough to follow." },
      ],
      { draftedBy: "The lab, made up" },
    ),
    labels: { project: "eve", workflow: "new-issues", type: "mark", tags: ["github"] },
    savedAt: "2026-12-09T20:00:00-06:00",
  },
];

/** A rule converted and then lost from rules/, as stale-issues was, Dec 10. */
export const LAB_GONE = ["made-up-lost"];
