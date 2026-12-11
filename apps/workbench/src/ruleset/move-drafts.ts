// The drafts saved before Rules was the one place move into it, word for word. Planning's word, Dec 9: "My two saved drafts
// move into Rules as drafts, word for word, and none is lost." Once, and what they were kept under is left as it was.
import { formOf, type RulesetDrafts } from "./drafts.ts";
import { noLabels } from "./ruleset.ts";

const listOf = (text: string | null): unknown => {
  try {
    return JSON.parse(text ?? "null");
  } catch {
    return null;
  }
};

export function moveOldDrafts(store: Pick<Storage, "getItem" | "setItem">, person: string, drafts: RulesetDrafts): void {
  const done = `wx.lines.rule-drafts-moved.${person}`;
  if (store.getItem(done) !== null) return;
  const saved = listOf(store.getItem(`wx.lines.rule-drafts.${person}`));
  // One left half-changed on the stage, which the base kept itself.
  const onStage = listOf(store.getItem(`wx.lines.draft.${person}`)) as { shape?: unknown; value?: unknown } | null;
  const all = [...(Array.isArray(saved) ? (saved as { rule?: unknown; savedAt?: unknown }[]) : []), ...(onStage?.shape === "rule" ? [{ rule: onStage.value, savedAt: "" }] : [])];
  // The newest is kept first, and each save goes to the front.
  all.toReversed().forEach((d, i) => {
    if (!d?.rule || typeof d.rule !== "object") return;
    drafts.save({ key: `moved-${all.length - i}`, rule: formOf(d.rule, "By hand"), labels: noLabels(), savedAt: typeof d.savedAt === "string" ? d.savedAt : "" });
  });
  store.setItem(done, "1");
}
