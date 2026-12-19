// Convert: one press puts a draft in the ruleset, accepted. Nate's pick, Dec 9, on planning's card "When you convert a draft
// into your ruleset, does that one press accept it?": "Yes, one press accepts it". Only Nate's press: mayAccept first, as
// rule 11 holds every Accept. It asks before it replaces a rule, and a yes within half a second of the ask asks again, the
// guards Lines' Accept has had since wb-8: a double click was measured to press twice, 17 ms apart. Where the rule is written is given to it: the lab's pretends. A write takes
// time, so a press while one runs writes nothing.
import type { Rule } from "@eve-lines/shapes";
import type { Actor } from "@wxbase/contracts";

import { parseRuleDraft } from "../drafts/rule-draft.ts";
import { mayAccept } from "../seam/only-owner.ts";
import { Refused } from "./place.ts";
import type { Labels } from "./ruleset.ts";

/** How long after the ask a press still comes too soon to be a yes: half a second. */
export const TOO_SOON_MS = 500;

export type Converted = { outcome: "done"; says: string } | { outcome: "asks"; says: string } | { outcome: "refused"; why: string };
export type Convert = (draft: { rule: Rule; labels: Labels }, who: Actor) => Promise<Converted>;

/** What a draft still lacks before it can be converted, the first thing, in plain words, or null. */
export function needsOf(rule: Rule, labels: Labels): string | null {
  const fit = parseRuleDraft(rule);
  if ("problem" in fit) return fit.problem;
  if (!labels.project && !labels.workflow && !labels.runs) return "say where it runs";
  if (!labels.project) return "it needs a project";
  if (!labels.workflow) return "it needs a workflow";
  return labels.type ? null : "say what it does";
}

/** One press at a time: a press while the last one is still at work, from the press until its write is done, does nothing. */
export function oneAtATime<A extends unknown[]>(press: (...a: A) => Promise<Converted>): (...a: A) => Promise<Converted> {
  let busy = false;
  return async (...a) => {
    if (busy) return { outcome: "refused", why: "Lines is still working on the last press. This one did nothing." };
    busy = true;
    try {
      return await press(...a);
    } finally {
      busy = false;
    }
  };
}

type Given = {
  owner: string | undefined;
  /** The rule already in the ruleset by this one's id, as it reads, when converting this one would replace it, or null. */
  holds: (rule: Rule) => string | null | Promise<string | null>;
  /** Writes the rule, accepted at this time. Says what it did, once it is done. */
  write: (draft: { rule: Rule; labels: Labels }, at: string) => Promise<string>;
  now?: () => string;
  clock?: () => number;
};

export function converter({ owner, holds, write, now = () => new Date().toISOString(), clock = () => Date.now() }: Given): Convert {
  // The rule the last press asked about, as both read. Only the very next press, over the same words, may answer it.
  let asked: { id: string; over: string; with: string; at: number } | null = null;
  return oneAtATime(async (draft, who) => {
    const pressed = clock();
    const answers = asked;
    asked = null;
    const may = mayAccept(who, owner);
    if (!may.ok) return { outcome: "refused", why: may.why };
    const needs = needsOf(draft.rule, draft.labels);
    if (needs) return { outcome: "refused", why: `It is not ready: ${needs}. Nothing changed.` };
    const id = draft.rule.id;
    const over = await holds(draft.rule);
    const mine = JSON.stringify(draft);
    if (over !== null) {
      const answered = answers !== null && answers.id === id && answers.over === over && answers.with === mine;
      const tooSoon = answered && pressed - answers.at < TOO_SOON_MS;
      if (!answered || tooSoon) {
        asked = { id, over, with: mine, at: pressed };
        return { outcome: "asks", says: `${tooSoon ? "That press came within half a second of the ask, so it asks again. " : ""}Rules already holds ${id}, and Convert would replace its words. Press Convert again to replace it, or give this one another id. Nothing changed yet.` };
      }
    }
    try {
      return { outcome: "done", says: await write(draft, now()) };
    } catch (e) {
      if (e instanceof Refused) return { outcome: "refused", why: `${e.message} Nothing changed.` };
      return { outcome: "refused", why: `It could not be written${e instanceof Error && e.message ? `: ${e.message}` : ""}. Look in Rules before you press Convert again.` };
    }
  });
}
