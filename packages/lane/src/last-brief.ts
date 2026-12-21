// The last Brief, in numbers and in picks: when it was posted, what Lines filed by itself, and what it asked a person. Worked out from what
// is kept, with no model call. An issue is named by its repo and number alone: none of its words are kept, so none are here. The page on the
// web has the same sum in agents/brief/agent/lib/brief-today.ts, the runs lane's, which may take it from here.
import { labelFor } from "@eve-lines/shapes";

import { isSureNo } from "./tickets.ts";
import type { BriefRecord, Ticket } from "./types.ts";

/**
 * What became of a card: Lines filed it, it waits for a person, they said yes or no, they picked another than the one suggested, or what was
 * done was undone. "Not this" alone is no answer yet: the card waits until one is picked.
 */
export type Became = "filed" | "waits" | "yes" | "no" | "picked" | "undone";

export interface LastBrief {
  /** Null when none has been posted. */
  readonly at: string | null;
  readonly filed: number;
  readonly asked: number;
  /** Of those asked, how many still wait for a person. */
  readonly waits: number;
  /** A Flag's sure noes: neither filed nor asked, and in no item. */
  readonly sureNo: number;
  /** `pick` is the label that went on when it was filed, what a person picked where they did, and else the option Lines suggested, or null. */
  readonly items: readonly { readonly subject: string; readonly rule: string; readonly pick: string | null; readonly filed: boolean; readonly became: Became }[];
}

/** As many cards as a page shows. The counts are of every card. */
export const LAST_BRIEF_MOST = 30;
export const NO_BRIEF: LastBrief = { at: null, filed: 0, asked: 0, waits: 0, sureNo: 0, items: [] };

/** `tickets` are those of the Brief's own decisions, or more. */
export function lastBrief(brief: BriefRecord | undefined, tickets: readonly Ticket[]): LastBrief {
  if (brief === undefined) return NO_BRIEF;
  const decisions = new Map<string, Ticket[]>();
  for (const t of tickets) decisions.set(t.decisionId, [...(decisions.get(t.decisionId) ?? []), t]);
  const items: LastBrief["items"][number][] = [];
  let sureNo = 0;
  for (const { rule, subject, decisionId } of brief.cards) {
    // A card with nothing to ask, or one whose issue already carried the rule's label, neither filed nor asked.
    const of = decisionId === null ? undefined : decisions.get(decisionId)?.sort((a, b) => a.rank - b.rank);
    const top = of?.[0];
    if (of === undefined || top === undefined) continue;
    if (isSureNo(top)) {
      sureNo++;
      continue;
    }
    // Filed by Lines itself, above a signed file line, whether a person undid it after or not.
    const done = of.find((t) => (t.state === "applied" || t.state === "undone") && t.appliedBy?.startsWith("lines:") === true);
    const person = of.find((t) => t.state === "applied" && t !== done);
    const became: Became = of.some((t) => t.state === "undone") && person === undefined && done?.state !== "applied" ? "undone" : done !== undefined ? "filed" : person === undefined ? "waits" : person.form === "flag" ? (person.pick === "no" ? "no" : "yes") : person.rank === 0 && !person.floor ? "yes" : "picked";
    items.push({ subject, rule, pick: done !== undefined ? labelFor(done) : person !== undefined ? person.pick : top.floor ? null : top.pick, filed: done !== undefined, became });
  }
  const filed = items.filter((i) => i.filed).length;
  return { at: brief.at, filed, asked: items.length - filed, waits: items.filter((i) => i.became === "waits").length, sureNo, items: items.slice(0, LAST_BRIEF_MOST) };
}
