// What a rule's float says beside its file's own words: its labels, and its marks, from the rules Rules shows.
import type { More } from "../rules/rule-views.ts";
import { liveWords } from "./live.ts";
import { type BriefAt, type RulesetItem, slugWords, WHERE_WORDS, whereOf } from "./ruleset.ts";
import { lineInWords, oneSided } from "./types.ts";

export const inFloat = (items: readonly RulesetItem[], brief: BriefAt = null): More => (id) => {
  const i = items.find((x) => x.key === `rule:${id}`);
  if (!i) return undefined;
  const { project, workflow, type, tags } = i.labels;
  const labels = [["Project", project], ["Workflow", workflow], ["Does", type]].flatMap(([label, v]) => (label && v ? [{ label, value: slugWords(v) }] : []));
  const where = whereOf(i.labels, brief);
  const asked = where === "asked";
  const live = liveWords(i.live, i.rule.id, { signed: i.state === "signed", runs: i.state !== "draft" && !i.off, asked });
  const lines = (i.signedLines ?? []).map((l) => ({ label: l.answer ? `Signed on ${l.answer}` : "Signed", value: `${l.model}. ${lineInWords(l, asked)}` }));
  const about = [...(where ? [{ label: "Where it runs", value: WHERE_WORDS[where] }] : []), ...(live ? [{ label: "Running now", value: live }] : []), ...lines, ...(oneSided(i.signedLines) ? [{ label: "The other side", value: oneSided(i.signedLines, asked) ?? "" }] : [])];
  return { asked, about, uncommitted: i.uncommitted || i.waiting, off: i.off, labels: [...labels, ...(tags.length ? [{ label: "Tags", value: tags.join(", ") }] : [])] };
};
