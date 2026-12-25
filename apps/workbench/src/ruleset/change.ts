// Undo, Turn off, Turn on, Reopen, and Delete, for a rule in the ruleset. Nate's picks on planning's cards, Dec 9: "Off pauses it, On resumes
// it", and, for Undo of a converted rule, "Back to a draft". Off keeps a rule accepted and its lines signed, and nothing
// runs it until it is on again. Undo makes a converted rule a draft to edit, with his yes and the undo both on record. And of Dec 10: "A Delete press, kept on
// record".
// Reopen is for a file line the undo guard shut: at 3 undos in its last 20 filings a rule stops filing by itself, and by
// Nate's ruling, Dec 7, only he reopens it. The page cannot see the guard's count, so its ask says what the press does.
//
// Each asks first, and only Nate's press does one: the same guards as Convert. Where it is written is given to it. A draft on a person's own
// device is no rule yet and no one else's, so its Delete is theirs: the orchestrator's word, Dec 23. It asks first all the same.
import type { Actor } from "@wxbase/contracts";

import { mayAccept } from "../seam/only-owner.ts";
import { type Converted, oneAtATime, TOO_SOON_MS } from "./convert.ts";
import { Refused } from "./place.ts";
import { type Change, changesOf, type RulesetItem } from "./ruleset.ts";

/**
 * `yes` is the press that answers the ask. Any other press asks, however often it comes, so a Cancel is never half a yes. `at` is when it was
 * pressed, for a caller that reads the rules between the press and here.
 */
export type MakeChange = (key: string, change: Change, yes: boolean, who: Actor, at?: number) => Promise<Converted>;

/** What each would do, said before it is done. */
const named = (i: RulesetItem) => i.rule.id || "this draft";
/** What a press leaves as it was. Signed lines are said only of a rule that has one, in use or not. */
export const stays = (i: RulesetItem): string => `stays accepted${i.state === "signed" || i.closedLines?.length ? ", and its signed lines stay signed" : ""}.`;
export const ASKS: Record<Change, (i: RulesetItem) => string> = {
  off: (i) => `Turn off ${named(i)}? It ${stays(i)} Nothing runs it until you turn it on.`,
  on: (i) => `Turn on ${named(i)}? It runs again, as it did before.`,
  reopen: (i) =>
    `Reopen ${named(i)}'s file line? At 3 undos in its last 20 filings, it stops filing by itself, and your Brief tells you. This starts that count again, so it may file by itself again once the Brief is next deployed. This page cannot see whether it is shut now.`,
  undo: (i) => `Send ${named(i)} back to a draft? It stops being a rule, and you can edit it and convert it again. Your yes and this undo both stay on record.`,
  delete: (i) =>
    i.state === "gone"
      ? `Delete ${named(i)}? Its folder is already gone. This closes your yes, and both stay on record.`
      : i.state === "draft"
        ? `Delete ${named(i)}? It leaves Rules. A copy of its words stays on this device, on record.${i.sentAt ? " The owner keeps the copy you sent." : ""}`
        : `Delete ${named(i)}? It leaves Rules, words and all, and is never taken in. Your yes and this delete both stay on record.`,
};

/** What has not happened yet, where a yes asks again. */
const STILL: Record<Change, string> = { off: "It is still on.", on: "It is still off.", reopen: "Nothing is reopened yet.", undo: "It is still a rule.", delete: "Nothing is deleted yet." };

/**
 * What a yes is held to: the rule, as it reads. Not whether its last change is running yet, nor what waits in a pull request. Any read may
 * move those while the rule stays as it was, and what is asked here turns on neither.
 */
const asItReads = (i: RulesetItem) => JSON.stringify({ ...i, live: undefined, pull: undefined });

const NOT: Record<Change, string> = {
  off: "Only an accepted rule that is on can be turned off.",
  on: "Only a rule that is off can be turned on.",
  reopen: "Only a rule with a file line you signed can be reopened.",
  undo: "Only a rule you converted can go back to a draft.",
  delete: "An accepted rule goes back to a draft first, by Undo. Then it can be deleted.",
};

type Given = {
  owner: string | undefined;
  /** The rule as Rules shows it now, or none. */
  find: (key: string) => RulesetItem | undefined;
  /** Whether a key is a draft on this device alone, which whoever writes here may delete. With none given, nothing is. */
  own?: (key: string) => boolean;
  /** Does it, at this time. Says what it did, once it is done. */
  write: (item: RulesetItem, change: Change, at: string) => Promise<string>;
  now?: () => string;
  clock?: () => number;
};

export function changer({ owner, find, own = () => false, write, now = () => new Date().toISOString(), clock = () => Date.now() }: Given): MakeChange {
  // What the last press asked about, the rule as it read, and when the question was given. Only the very next press may answer it.
  let asked: { key: string; change: Change; over: string; at: number } | null = null;
  return oneAtATime(async (key, change, yes, who, pressed = clock()) => {
    const answers = asked;
    asked = null;
    // First, before the rule is even looked for. Anything that is not a person's own draft here is the owner's to change.
    const may = change === "delete" && who.kind === "person" && own(key) ? { ok: true as const } : mayAccept(who, owner);
    if (!may.ok) return { outcome: "refused", why: may.why };
    const item = find(key);
    if (!item) return { outcome: "refused", why: "That rule is not in Rules any more. Nothing changed." };
    if (!changesOf(item).includes(change)) return { outcome: "refused", why: `${NOT[change]} Nothing changed.` };
    const over = asItReads(item);
    const same = answers !== null && answers.key === key && answers.change === change;
    // A yes that is not taken says why, so a person never finds the same question there and no reason.
    const again = !yes
      ? ""
      : !same
        ? `Something else was pressed since this was asked, so it asks again. ${STILL[change]} `
        : answers.over !== over
          ? `The rule changed while you read this, so it asks again. ${STILL[change]} `
          : pressed - answers.at < TOO_SOON_MS
            ? "That press came within half a second of the ask, so it asks again. "
            : null;
    if (again !== null) {
      // Timed from the question, not from the press that asked for it: the rules may be read in between, and no one can answer before it shows.
      asked = { key, change, over, at: clock() };
      return { outcome: "asks", says: `${again}${ASKS[change](item)}` };
    }
    try {
      return { outcome: "done", says: await write(item, change, now()) };
    } catch (e) {
      if (e instanceof Refused) return { outcome: "refused", why: `${e.message} Nothing changed.` };
      return { outcome: "refused", why: `It could not be written${e instanceof Error && e.message ? `: ${e.message}` : ""}. Look in Rules before you press again.` };
    }
  });
}
