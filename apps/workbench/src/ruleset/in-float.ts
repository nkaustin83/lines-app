// What a rule's float says beside its file's own words: its labels, and its marks, from the rules Rules shows.
import type { More } from "../rules/rule-views.ts";
import { type RulesetItem, slugWords } from "./ruleset.ts";

export const inFloat = (items: readonly RulesetItem[]): More => (id) => {
  const i = items.find((x) => x.key === `rule:${id}`);
  if (!i) return undefined;
  const { project, workflow, type, tags } = i.labels;
  const labels = [["Project", project], ["Workflow", workflow], ["Rule type", type]].flatMap(([label, v]) => (label && v ? [{ label, value: slugWords(v) }] : []));
  return { uncommitted: i.uncommitted || i.waiting, off: i.off, labels: [...labels, ...(tags.length ? [{ label: "Tags", value: tags.join(", ") }] : [])] };
};
