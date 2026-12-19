// The last Brief, for the hosted page's figure, Nate's shell order of Dec 16, Part 2, "At a glance": when it ran, how many of
// its cards Lines filed by itself, and how many asked a person. Read from the Brief's own store, with no model call. An issue is
// named by its repo and number alone: none of its words are kept, so none are here. The workbench's route serves it, behind its
// one guard.
import { isSureNo, labelFor, type Store, type Ticket } from "@eve-lines/lane";

import { byDecision } from "./chat-state.ts";
import { theStore } from "./store.ts";

export interface BriefToday {
  /** When the last Brief was posted, by the 8 a.m. run or by "@Lines brief". Null when none has been. */
  readonly at: string | null;
  readonly filed: number;
  readonly asked: number;
  /** A Flag's sure noes: neither filed nor asked, and in no item. */
  readonly sureNo: number;
  /** `pick` is the label that went on when it was filed, and else the option Lines suggested. */
  readonly items: readonly { readonly subject: string; readonly rule: string; readonly pick: string | null; readonly filed: boolean }[];
}

/** As many cards as a page shows. The counts are of every card. */
const MOST_ITEMS = 30;

/** Filed by Lines itself, above a signed file line, whether a person undid it after or not. packages/lane's guard.ts:10 counts the same. */
const filedByLines = (t: Ticket) => (t.state === "applied" || t.state === "undone") && t.appliedBy?.startsWith("lines:") === true;

export async function briefToday(store: () => Promise<Pick<Store, "list" | "briefs">> = theStore): Promise<BriefToday> {
  const kept = await store();
  const [tickets, briefs] = await Promise.all([kept.list(), kept.briefs()]);
  const last = briefs.at(-1);
  if (last === undefined) return { at: null, filed: 0, asked: 0, sureNo: 0, items: [] };
  const decisions = byDecision(tickets);
  const items: BriefToday["items"][number][] = [];
  let sureNo = 0;
  for (const { rule, subject, decisionId } of last.cards) {
    // A card with nothing to ask, or one whose issue already carried the rule's label, neither filed nor asked.
    const of = decisionId === null ? undefined : decisions.get(decisionId);
    const top = of?.[0];
    if (of === undefined || top === undefined) continue;
    if (isSureNo(top)) {
      sureNo += 1;
      continue;
    }
    const done = of.find(filedByLines);
    items.push({ subject, rule, pick: done !== undefined ? labelFor(done) : top.floor ? null : top.pick, filed: done !== undefined });
  }
  const filed = items.filter((i) => i.filed).length;
  return { at: last.at, filed, asked: items.length - filed, sureNo, items: items.slice(0, MOST_ITEMS) };
}
