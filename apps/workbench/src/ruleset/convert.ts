// Convert: one press puts a draft in the ruleset, accepted. Nate's pick, Dec 9, on planning's card "When you convert a draft
// into your ruleset, does that one press accept it?": "Yes, one press accepts it". Only Nate's press: mayAccept first, as
// rule 11 holds every Accept. It asks before it replaces a rule, and a yes within half a second of the ask asks again, the
// guards Lines' Accept has had since wb-8: a double click was measured to press twice, 17 ms apart. Where the rule is written is given to it: the lab's pretends. A write takes
// time, so a press while one runs writes nothing.
import type { Rule } from "@eve-lines/shapes";
import type { Actor } from "@wxbase/contracts";

import { parseRuleDraft } from "../drafts/rule-draft.ts";
import { mayAccept } from "../seam/only-owner.ts";
import { type LapListener, type Teller, tellerOf } from "./convert-lap.ts";
import { Refused } from "./place.ts";
import type { Labels } from "./ruleset.ts";

/** How long after the ask a press still comes too soon to be a yes: half a second. */
export const TOO_SOON_MS = 500;

export type Converted = { outcome: "done"; says: string } | { outcome: "asks"; says: string } | { outcome: "refused"; why: string };
/** `on` hears the press as it goes: convert-lap.ts. `at` is when it was pressed, for a caller that does anything between the press and here. */
export type Convert = (draft: { rule: Rule; labels: Labels }, who: Actor, on?: LapListener, at?: number) => Promise<Converted>;

/**
 * The first pick a draft still lacks at the top of its form, or null. Where there is more than one project and nothing says which, as in a
 * rules repo with no rules/brief.json, Lines waits for the pick, so the words say what to do.
 */
export function pickOf(labels: Labels): string | null {
  if (!labels.project && !labels.workflow && !labels.runs) return "say where it runs";
  if (!labels.project) return "pick its project";
  if (!labels.workflow) return "pick its workflow";
  return labels.type ? null : "say what it does";
}

/** What a draft still lacks before it can be converted, the first thing, in plain words, or null. */
export function needsOf(rule: Rule, labels: Labels): string | null {
  const fit = parseRuleDraft(rule);
  return "problem" in fit ? fit.problem : pickOf(labels);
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
  /** The rule already in the ruleset by this one's id, as it reads, when converting this one would replace it, or null. It throws Refused, with all there is to say, where the rules could not be read. */
  holds: (rule: Rule) => string | null | Promise<string | null>;
  /** Writes the rule, accepted at this time. Says what it did, once it is done, and tells the lap its sectors, from the second on. */
  write: (draft: { rule: Rule; labels: Labels }, at: string, lap: Teller) => Promise<string>;
  now?: () => string;
  clock?: () => number;
};

export function converter({ owner, holds, write, now = () => new Date().toISOString(), clock = () => Date.now() }: Given): Convert {
  // The rule the last press asked about, as both read, and when the question was given. Only the very next press, over the same words, may
  // answer it.
  let asked: { id: string; over: string; with: string; at: number } | null = null;
  // The last question given for each rule and not answered yet, so one that is asked again says why.
  const open = new Map<string, { over: string; with: string }>();
  return oneAtATime(async (draft, who, on, pressed = clock()) => {
    const answers = asked;
    asked = null;
    const may = mayAccept(who, owner);
    if (!may.ok) return { outcome: "refused", why: may.why };
    const needs = needsOf(draft.rule, draft.labels);
    if (needs) return { outcome: "refused", why: `It is not ready: ${needs}. Nothing changed.` };
    const id = draft.rule.id;
    const lap = tellerOf(on, clock);
    /** A refusal stops the lap where it is, in the words the press gives. */
    const refused = (why: string): Converted => {
      lap.stop(why);
      return { outcome: "refused", why };
    };
    let over: string | null;
    lap.start(1);
    try {
      over = await holds(draft.rule);
    } catch (e) {
      // It could not be seen whether Rules holds this one, so nothing may be written over it unasked. Nothing was.
      if (e instanceof Refused) return refused(e.message);
      throw e;
    }
    lap.end();
    const mine = JSON.stringify(draft);
    if (over !== null) {
      const last = open.get(id);
      const again =
        answers !== null && answers.id === id && answers.over === over && answers.with === mine
          ? pressed - answers.at < TOO_SOON_MS
            ? "That press came within half a second of the ask, so it asks again. "
            : null
          : !last
            ? ""
            : last.over !== over
              ? "The rule in Rules changed while you read this, so it asks again. "
              : last.with !== mine
                ? "This draft is not the same as the one it asked about, so it asks again. "
                : "Something else was pressed since this was asked, so it asks again. ";
      if (again !== null) {
        // Timed from the question, not from the press that asked for it: the rules are read in between, and no one can answer before it shows.
        asked = { id, over, with: mine, at: clock() };
        open.set(id, { over, with: mine });
        return { outcome: "asks", says: `${again}Rules already holds ${id}, and Convert would replace its words. Press Convert again to replace it, or give this one another id. Nothing is replaced yet.` };
      }
    }
    open.delete(id);
    try {
      return { outcome: "done", says: await write(draft, now(), lap) };
    } catch (e) {
      if (e instanceof Refused) return refused(`${e.message} Nothing changed.`);
      return refused(`It could not be written${e instanceof Error && e.message ? `: ${e.message}` : ""}. Look in Rules before you press Convert again.`);
    }
  });
}
