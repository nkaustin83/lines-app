// Undo, Turn off, Turn on, Reopen, and Delete, for a rule in the ruleset. Nate's picks on planning's cards, Dec 9: "Off pauses it, On resumes
// it", and, for Undo of a converted rule, "Back to a draft". Off keeps a rule accepted and its lines signed, and nothing
// runs it until it is on again. Undo makes a converted rule a draft to edit, with his yes and the undo both on record. And of Dec 10: "A Delete press, kept on
// record".
// Reopen is for a file line the undo guard shut: at 3 undos in its last 20 filings a rule stops filing by itself, and by
// Nate's ruling, Dec 7, only he reopens it. The page cannot see the guard's count, so its ask says what the press does.
//
// Each asks first, and only Nate's press does one: the same guards as Convert. Where it is written is given to it.
import type { Actor } from "@wxbase/contracts";

import { mayAccept } from "../seam/only-owner.ts";
import { type Converted, oneAtATime, TOO_SOON_MS } from "./convert.ts";
import { Refused } from "./place.ts";
import { type Change, changesOf, type RulesetItem } from "./ruleset.ts";

/** `yes` is the press that answers the ask. Any other press asks, however often it comes, so a Cancel is never half a yes. */
export type MakeChange = (key: string, change: Change, yes: boolean, who: Actor) => Promise<Converted>;

/** What each would do, said before it is done. */
const named = (i: RulesetItem) => i.rule.id || "this draft";
export const ASKS: Record<Change, (i: RulesetItem) => string> = {
  off: (i) => `Turn off ${named(i)}? It stays accepted, and its signed lines stay signed. Nothing runs it until you turn it on.`,
  on: (i) => `Turn on ${named(i)}? It runs again, as it did before.`,
  reopen: (i) =>
    `Reopen ${named(i)}'s file line? At 3 undos in its last 20 filings, it stops filing by itself, and your Brief tells you. This starts that count again, so it may file by itself again once the Brief is next deployed. This page cannot see whether it is shut now.`,
  undo: (i) => `Send ${named(i)} back to a draft? It stops being a rule, and you can edit it and convert it again. Your yes and this undo both stay on record.`,
  delete: (i) =>
    i.state === "gone"
      ? `Delete ${named(i)}? Its folder is already gone. This closes your yes, and both stay on record.`
      : i.state === "draft"
        ? `Delete ${named(i)}? It leaves Rules. A copy of its words stays on this device, on record.`
        : `Delete ${named(i)}? It leaves Rules, words and all, and is never taken in. Your yes and this delete both stay on record.`,
};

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
  /** Does it, at this time. Says what it did, once it is done. */
  write: (item: RulesetItem, change: Change, at: string) => Promise<string>;
  now?: () => string;
  clock?: () => number;
};

export function changer({ owner, find, write, now = () => new Date().toISOString(), clock = () => Date.now() }: Given): MakeChange {
  // What the last press asked about, and the rule as it read. Only the very next press may answer it.
  let asked: { key: string; change: Change; over: string; at: number } | null = null;
  return oneAtATime(async (key, change, yes, who) => {
    const pressed = clock();
    const answers = asked;
    asked = null;
    const may = mayAccept(who, owner);
    if (!may.ok) return { outcome: "refused", why: may.why };
    const item = find(key);
    if (!item) return { outcome: "refused", why: "That rule is not in Rules any more. Nothing changed." };
    if (!changesOf(item).includes(change)) return { outcome: "refused", why: `${NOT[change]} Nothing changed.` };
    const over = JSON.stringify(item);
    const answered = yes && answers !== null && answers.key === key && answers.change === change && answers.over === over;
    const tooSoon = answered && pressed - answers.at < TOO_SOON_MS;
    if (!answered || tooSoon) {
      asked = { key, change, over, at: pressed };
      return { outcome: "asks", says: `${tooSoon ? "That press came within half a second of the ask, so it asks again. " : ""}${ASKS[change](item)}` };
    }
    try {
      return { outcome: "done", says: await write(item, change, now()) };
    } catch (e) {
      if (e instanceof Refused) return { outcome: "refused", why: `${e.message} Nothing changed.` };
      return { outcome: "refused", why: `It could not be written${e instanceof Error && e.message ? `: ${e.message}` : ""}. Look in Rules before you press again.` };
    }
  });
}
