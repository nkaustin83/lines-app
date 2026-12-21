// Rules, the one ruleset: what each rule is labeled, and how Rules sorts, filters, marks, and copies them. Plain code with
// nothing of the page in it, so node tests it. Nate's answers, Dec 9: on wb-rule-belongs, "One project and one workflow for
// each rule, picked from lists you keep, plus free tags."; on wb-rule-type, "What the rule does in the app, like label,
// route, or flag."; and his words: "visual sectional organization by custom filter with the default being project and rule
// type". Where labels are kept is the engine's: docs/lanes/engine.md, labels.json beside rule.json.
import { doesOf, type Rule, runsInBrief } from "@eve-lines/shapes";

import type { ClosedLine } from "./closed.ts";
import type { Live } from "./live.ts";
import type { OpenPull } from "./place.ts";
import { blankOptions, typeOf, TYPE_WORDS } from "./types.ts";

/** A rule's labels. A draft may lack any of them. */
/** `type` is what the rule does: label, route, mark, by its one name. `runs` is "asked" for one that runs only when asked. */
export type Labels = { project: string | null; workflow: string | null; type: string | null; runs?: "asked" | undefined; tags: string[] };
export const noLabels = (): Labels => ({ project: null, workflow: null, type: null, tags: [] });

/** The lists Nate keeps. Types start with his three, and he adds to them as he does projects. */
export type Lists = { project: string[]; workflow: string[]; type: string[] };
export type ListName = keyof Lists;
export const FIRST_TYPES = ["label", "route", "mark"];

/** The project and workflow the Brief runs, as rules/brief.json has them, or null where there is none. */
export type BriefAt = { readonly project: string; readonly workflow: string } | null;
export type Where = "brief" | "asked";
export const WHERE_WORDS: Record<Where, string> = { brief: "In the Brief, on new GitHub issues", asked: "Only when asked" };
/**
 * Why In the Brief is not there to pick, and what brings it back. The Brief runs the rules this Lines was built with, its own repo's, so a
 * rules repo of its own has none to offer. It is said wherever the choice is left out, so no one looks for it.
 */
export const NO_BRIEF = "In the Brief is not here to pick, since rules/brief.json does not say what the Brief runs. It comes back once your rules are in this Lines' own repo, with that file beside them.";
/** Where a rule runs, by its labels, or null while nothing says yet. */
export const whereOf = (l: Labels, brief: BriefAt): Where | null =>
  !l.project && !l.workflow && !l.runs ? null : runsInBrief({ project: l.project ?? "", workflow: l.workflow ?? "", runs: l.runs }, brief) ? "brief" : "asked";
/** The one there is to pick, or null. */
const only = (xs: readonly string[] | undefined): string | null => (xs?.length === 1 ? (xs[0] ?? null) : null);
/**
 * The labels that say it. In the Brief takes the Brief's project and workflow; a rule with neither yet starts in them either way. Where
 * there is no Brief to take them from, as in a rules repo of its own, the owner's only project and only workflow are taken, since there is
 * nothing to pick between.
 */
export function runAt(l: Labels, where: Where, brief: BriefAt, lists?: Pick<Lists, "project" | "workflow">): Labels {
  const { runs: _, ...rest } = l;
  if (where === "brief") return { ...rest, project: brief?.project ?? l.project, workflow: brief?.workflow ?? l.workflow };
  return { ...rest, project: l.project ?? brief?.project ?? only(lists?.project), workflow: l.workflow ?? brief?.workflow ?? only(lists?.workflow), runs: "asked" };
}

/** A signed line, as Rules keeps it. `answer` is the side of a Flag. `measuredAt` is when its race ran, so a race acted on is not asked about again. */
export type SignedLine = { readonly model: string; readonly call: number; readonly file: number | null; readonly answer?: "yes" | "no" | undefined; readonly measuredAt?: string | undefined };

/** gone: Nate converted it, and its folder is not in rules/ any more. */
export type RuleState = "draft" | "accepted" | "signed" | "gone";
export type RulesetItem = {
  /** Its own name on the page: a rule's id, or a draft's key, since a draft may have no id yet. */
  key: string;
  rule: Rule;
  labels: Labels;
  state: RuleState;
  /** Accepted by one press, and not in the engine's commit yet. Nate, Dec 9: "It says accepted, and not committed yet, both." */
  uncommitted: boolean;
  /** Turned off by Nate: still accepted, and nothing runs it. */
  off: boolean;
  /** Accepted by a press of Convert, so it can go back to a draft. */
  converted: boolean;
  /** Deleting it would take a rule that was there before it, or there is no yes of Nate's for a Delete to end. */
  noDelete: boolean;
  /** Turned off or on, or sent back to a draft, and the engine's commit has not caught up. */
  waiting: boolean;
  /** It has a file line Nate signed, so it may file by itself, and the undo guard may have shut it. */
  fileLine?: boolean | undefined;
  /** What eve said of a draft it wrote: advice, kept with the draft on this device, and never in the rule. */
  advice?: readonly string[] | undefined;
  madeUp: boolean;
  /** A yes for it that waits in a pull request, not merged yet. */
  pull?: OpenPull | undefined;
  /** A draft a member sent the owner: who sent it. And a draft of one's own that was sent: when. */
  sentBy?: string | undefined;
  sentAt?: string | undefined;
  /** What a draft still lacks, in plain words, or null. */
  needs: string | null;
  /** Whether the running Lines holds it as it is now, where that is known: live.ts. */
  live?: Live | undefined;
  /** Its signed lines, when it is signed: one for a Sort or a Rate, and one for each signed side of a Flag, yes first. */
  signedLines?: readonly SignedLine[] | undefined;
  /** The signed lines in its file that are not in use, and why: closed.ts. */
  closedLines?: readonly ClosedLine[] | undefined;
};

/** What can be done to a rule in the ruleset. */
export type Change = "off" | "on" | "reopen" | "undo" | "delete";
/**
 * Off and On for any accepted rule, Reopen for one with a file line Nate signed, and Undo for one Nate converted. Delete, by his pick of Dec 10, "A Delete press, kept on
 * record": for a draft, a converted rule not yet taken in, and one whose folder is gone. Any other accepted rule, and one
 * converted over another, goes back to a draft by Undo first.
 */
export const changesOf = (i: RulesetItem): Change[] => {
  if (i.state === "draft" || i.state === "gone") return i.noDelete ? [] : ["delete"];
  return [i.off ? "on" : "off", ...(i.fileLine && i.state === "signed" ? ["reopen" as const] : []), ...(i.converted ? ["undo" as const] : []), ...(i.uncommitted && !i.noDelete ? ["delete" as const] : [])];
};

/** A label as a person reads it: new-issues is New issues. */
export const slugWords = (slug: string) => slug.replaceAll("-", " ").replace(/^./, (c) => c.toUpperCase());

/** What a person types, as a label is kept: lowercase words joined by dashes. Empty when nothing is left. */
export const slugOf = (typed: string) =>
  typed
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** Free tags, typed with commas between them, each once. */
export const tagsOf = (typed: string) => [...new Set(typed.split(",").map(slugOf).filter(Boolean))];

/**
 * What Rules may be sorted into sections by: each rule has one of each, so it shows once. `form` is its Type: Sort, Flag or Rate. `type`
 * is what it Does, and keeps the name labels.json and every kept filter have for it.
 */
export type SectionBy = "project" | "form" | "type" | "workflow" | "state";
export const SECTION_WORDS: Record<SectionBy, string> = { project: "Project", form: "Type", type: "Does", workflow: "Workflow", state: "State" };
/** The same, inside a sentence: "by project, then what it does". */
export const BY_WORDS: Record<SectionBy, string> = { project: "project", form: "type", type: "what it does", workflow: "workflow", state: "state" };
/** What Rules may be narrowed to. A rule may have many tags, so a tag narrows and never sorts. */
export type Narrow = { project: string | null; workflow: string | null; tag: string | null; form: string | null; type: string | null; state: string | null };
export const NARROW_WORDS: Record<keyof Narrow, string> = { project: "Project", workflow: "Workflow", tag: "Tag", form: "Type", type: "Does", state: "State" };
export type View = { by: SectionBy; then: SectionBy | "none"; show: Narrow };

/** By Nate's words: project, then what each rule does, which he called its rule type, and every rule. */
export const defaultView = (): View => ({ by: "project", then: "type", show: { project: null, workflow: null, tag: null, form: null, type: null, state: null } });
export const isDefault = (v: View) => JSON.stringify(v) === JSON.stringify(defaultView());

/** A kept view, read back. Anything that is not one falls back to the default for it. */
export function parseView(raw: unknown): View {
  const d = defaultView();
  const r = (raw && typeof raw === "object" ? raw : {}) as { by?: unknown; then?: unknown; show?: unknown };
  const isBy = (x: unknown): x is SectionBy => typeof x === "string" && Object.hasOwn(SECTION_WORDS, x);
  const by = isBy(r.by) ? r.by : d.by;
  const then = (isBy(r.then) && r.then !== by) || r.then === "none" ? (r.then as View["then"]) : d.then === by ? "none" : d.then;
  const given = (r.show && typeof r.show === "object" ? r.show : {}) as Record<string, unknown>;
  const show = { ...d.show };
  for (const k of Object.keys(show) as (keyof Narrow)[]) if (typeof given[k] === "string") show[k] = given[k] as string;
  // A filter kept before Dec 18, 2026 may say flag, the old word for mark.
  if (show.type !== null) show.type = doesOf(show.type);
  return { by, then, show };
}

const UNCOMMITTED = "not-committed-yet";
const OFF = "off";
export const STATES = ["draft", "accepted", UNCOMMITTED, "signed", OFF, "gone"] as const;
const isIn = (i: RulesetItem, state: string) => (state === UNCOMMITTED ? i.uncommitted || i.waiting : state === OFF ? i.off : i.state === state);

const matches = (i: RulesetItem, show: Narrow) =>
  (show.project === null || (i.labels.project ?? "") === show.project) &&
  (show.workflow === null || (i.labels.workflow ?? "") === show.workflow) &&
  (show.form === null || typeOf(i.rule) === show.form) &&
  (show.type === null || (i.labels.type ?? "") === show.type) &&
  (show.tag === null || i.labels.tags.includes(show.tag)) &&
  (show.state === null || isIn(i, show.state));

const valueOf = (i: RulesetItem, by: SectionBy) => (by === "state" ? i.state : by === "form" ? typeOf(i.rule) : (i.labels[by] ?? ""));
/** A section's name as a person reads it. A rule with none has a section that says so, and it comes first: it needs a person. */
export const sectionWords = (by: SectionBy | keyof Narrow, value: string) =>
  !value ? (by === "type" ? "Nothing to do yet" : `No ${(by === "tag" ? "tag" : SECTION_WORDS[by]).toLowerCase()} yet`) : by === "tag" ? value : by === "form" ? (TYPE_WORDS[value as keyof typeof TYPE_WORDS] ?? slugWords(value)) : slugWords(value);

export type Group = { value: string; words: string; items: RulesetItem[] };
export type Section = Group & { groups: Group[] };

/** The rules a view shows, in its sections: none first, then Nate's own order for types and states, and by name for the rest. */
export function sectionsOf(items: readonly RulesetItem[], view: View, lists: Lists): Section[] {
  const rank = (by: SectionBy, v: string) => {
    if (!v) return -1;
    const order: readonly string[] = by === "type" ? lists.type : by === "form" ? Object.keys(TYPE_WORDS) : by === "state" ? ["draft", "gone", "accepted", "signed"] : [];
    const at = order.indexOf(v);
    return at < 0 ? order.length : at;
  };
  const split = (all: readonly RulesetItem[], by: SectionBy): Group[] => {
    const at = new Map<string, RulesetItem[]>();
    for (const i of all) at.set(valueOf(i, by), [...(at.get(valueOf(i, by)) ?? []), i]);
    return [...at]
      .sort(([a], [b]) => rank(by, a) - rank(by, b) || a.localeCompare(b))
      .map(([value, its]) => ({ value, words: sectionWords(by, value), items: its.toSorted((a, b) => (a.rule.id || "~").localeCompare(b.rule.id || "~")) }));
  };
  const { by, then } = view;
  return split(items.filter((i) => matches(i, view.show)), by).map((s) => ({ ...s, groups: then === "none" ? [{ value: "", words: "", items: s.items }] : split(s.items, then) }));
}

/** Each narrowing's choices: what the rules on the page have. */
export function narrowChoices(items: readonly RulesetItem[]): Record<keyof Narrow, string[]> {
  const some = (f: (i: RulesetItem) => string[]) => [...new Set(items.flatMap(f))].toSorted((a, b) => a.localeCompare(b));
  return {
    project: some((i) => [i.labels.project ?? ""]),
    workflow: some((i) => [i.labels.workflow ?? ""]),
    tag: some((i) => i.labels.tags),
    form: Object.keys(TYPE_WORDS).filter((f) => items.some((i) => typeOf(i.rule) === f)),
    type: some((i) => [i.labels.type ?? ""]),
    state: STATES.filter((s) => items.some((i) => isIn(i, s))),
  };
}

/** Nothing written yet. New rule picks a type, and where it runs, before a word is written, and leaves nothing in Rules for that. */
export const isBlank = ({ rule, labels }: { rule: Rule; labels: Labels }) =>
  !rule.id && !rule.question && labels.tags.length === 0 && rule.options.every((o) => !o.sentence && (!o.id || (typeOf(rule) === "flag" && blankOptions("flag").some((x) => x.id === o.id))));

/** A copied rule's id: the new project's name, then the rule's own, without the old project's name in front. */
export const copyId = (id: string, from: string | null, to: string) => `${to}-${from && id.startsWith(`${from}-`) ? id.slice(from.length + 1) : id}`;

/**
 * Copy to project. Nate's notes on wb-rule-belongs: "A rule's lines are measured on one project's cases, so a rule two
 * projects use needs its own race and lines in each. Kept twice, each copy keeps its own evidence." So the copy is a draft,
 * with the same words, its own id, no one who accepted it, and no lines.
 */
export function copyToProject(item: RulesetItem, to: string, taken: readonly string[]): { rule: Rule; labels: Labels } | { problem: string } {
  if (!to) return { problem: "Pick the project it goes to." };
  if (to === item.labels.project) return { problem: `${item.rule.id} is already in ${slugWords(to)}.` };
  const id = copyId(item.rule.id, item.labels.project, to);
  if (taken.includes(id)) return { problem: `${slugWords(to)} already has ${id}.` };
  const { madeUp: _, ...rule } = item.rule;
  return { rule: { ...rule, id, acceptedBy: null, acceptedAt: null }, labels: { ...item.labels, tags: [...item.labels.tags], project: to } };
}
