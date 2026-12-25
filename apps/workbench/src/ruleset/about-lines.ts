// What a rule's lines come to that its owner may not know: one that is signed and not in use, none open, or what an application can work
// out from being left to a person. Said on the rule's row in Rules, and in its float. Planning's answers 2 and 5 of Dec 20.
import { closedWords, noOpenLine } from "./closed.ts";
import type { May } from "./may.ts";
import { type BriefAt, type RulesetItem, whereOf } from "./ruleset.ts";
import { canWorkOut } from "./types.ts";

export type AboutLine = { readonly what: "not-in-use" | "none-open" | "worked-out"; readonly says: string };

/** `may` says who it is said to. `elsewhere`: the rules are in a repo this Lines does not run, so nothing here asks them. */
export function aboutLines(item: RulesetItem, may: May, { brief = null, elsewhere = false }: { brief?: BriefAt; elsewhere?: boolean } = {}): AboutLine[] {
  // A draft is not on, a yes not committed yet is not either, and one that is off says so itself.
  if (item.state === "draft" || item.state === "gone" || item.off || item.uncommitted || item.madeUp || elsewhere) return [];
  const told = item.state === "signed" ? canWorkOut(item.signedLines) : null;
  return [
    ...closedWords(item.closedLines ?? [], may).map((says) => ({ what: "not-in-use" as const, says })),
    ...(item.state === "accepted" ? [{ what: "none-open" as const, says: noOpenLine({ id: item.rule.id, asked: whereOf(item.labels, brief) !== "brief", floor: item.rule.floor, closed: item.closedLines ?? [], may }) }] : []),
    ...(told ? [{ what: "worked-out" as const, says: told }] : []),
  ];
}
