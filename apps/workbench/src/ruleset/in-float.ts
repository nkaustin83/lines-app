// What a rule's float says beside its file's own words: its labels, and its marks, from the rules Rules shows.
import type { More } from "../rules/rule-views.ts";
import { aboutLines } from "./about-lines.ts";
import { liveWords } from "./live.ts";
import type { May } from "./may.ts";
import { type BriefAt, type RulesetItem, slugWords, WHERE_WORDS, whereOf } from "./ruleset.ts";
import { lineInWords, oneSided } from "./types.ts";

const ABOUT_LINES = { "not-in-use": "Not in use", "none-open": "Its lines", "worked-out": "What an application can tell" } as const;
export const inFloat = (items: readonly RulesetItem[], /** Who it is said to. */ may: May, brief: BriefAt = null, /** Says nothing of what its lines come to: to a visitor, or where nothing here runs the rules. */ quiet = false): More => (id) => {
  const i = items.find((x) => x.key === `rule:${id}`);
  if (!i) return undefined;
  const { project, workflow, type, tags } = i.labels;
  const labels = [["Project", project], ["Workflow", workflow], ["Does", type]].flatMap(([label, v]) => (label && v ? [{ label, value: slugWords(v) }] : []));
  const where = whereOf(i.labels, brief);
  const asked = where === "asked";
  const told = { mine: may("sign"), asked };
  const live = liveWords(i.live, i.rule.id, { signed: i.state === "signed", runs: i.state !== "draft" && !i.off, ...told });
  const lines = (i.signedLines ?? []).map((l) => ({ label: l.answer ? `Signed on ${l.answer}` : "Signed", value: `${l.model}. ${lineInWords(l, told)}` }));
  const about = [...(where ? [{ label: "Where it runs", value: WHERE_WORDS[where] }] : []), ...(live ? [{ label: "Running now", value: live }] : []), ...lines, ...(oneSided(i.signedLines, told) ? [{ label: "The other side", value: oneSided(i.signedLines, told) ?? "" }] : []), ...(quiet ? [] : aboutLines(i, may, { brief })).map((l) => ({ label: ABOUT_LINES[l.what], value: l.says }))];
  return { asked, about, uncommitted: i.uncommitted || i.waiting, off: i.off, labels: [...labels, ...(tags.length ? [{ label: "Tags", value: tags.join(", ") }] : [])] };
};
