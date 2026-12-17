// Rules, the one ruleset: what each rule is labeled, and how Rules sorts, filters, marks, and copies them. Plain code with
// nothing of the page in it, so node tests it. Nate's answers, Dec 9: on wb-rule-belongs, "One project and one workflow for
// each rule, picked from lists you keep, plus free tags."; on wb-rule-type, "What the rule does in the app, like label,
// route, or flag."; and his words: "visual sectional organization by custom filter with the default being project and rule
// type". Where labels are kept is the engine's: docs/lanes/engine.md, labels.json beside rule.json.
import type { Rule } from "@eve-lines/shapes";

/** A rule's labels. A draft may lack any of them. */
export type Labels = { project: string | null; workflow: string | null; type: string | null; tags: string[] };
export const noLabels = (): Labels => ({ project: null, workflow: null, type: null, tags: [] });

/** The lists Nate keeps. Types start with his three, and he adds to them as he does projects. */
export type Lists = { project: string[]; workflow: string[]; type: string[] };
export type ListName = keyof Lists;
export const FIRST_TYPES = ["label", "route", "flag"];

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
  /** A draft a member sent the owner: who sent it. And a draft of one's own that was sent: when. */
  sentBy?: string | undefined;
  sentAt?: string | undefined;
  /** What a draft still lacks, in plain words, or null. */
  needs: string | null;
  /** Its signed line, when it is signed: its model and both lines. */
  signedLine?: { readonly model: string; readonly call: number; readonly file: number | null } | undefined;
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

const SAYS_NO = /^(no|not|never|cannot|does-not|is-not|has-no)(-|$)/;

/**
 * The shape of a rule's answer, read from its options, for the small mark on its row. Yes or no: two options beside the way
 * out, one of them the other's no. Anything else is pick one, and says of how many. Blank options are not counted.
 */
export function answerShape(rule: Pick<Rule, "options" | "wayOut">): string {
  const ids = rule.options.map((o) => o.id).filter(Boolean);
  if (ids.length < 2) return "No options yet";
  const real = ids.filter((id) => id !== rule.wayOut);
  if (real.length === 2 && real.filter((id) => SAYS_NO.test(id)).length === 1) return "Yes or no";
  return `Pick one of ${ids.length}`;
}

/** What Rules may be sorted into sections by: each rule has one of each, so it shows once. */
export type SectionBy = "project" | "type" | "workflow" | "state";
export const SECTION_WORDS: Record<SectionBy, string> = { project: "Project", type: "Rule type", workflow: "Workflow", state: "State" };
/** What Rules may be narrowed to. A rule may have many tags, so a tag narrows and never sorts. */
export type Narrow = { project: string | null; workflow: string | null; tag: string | null; type: string | null; state: string | null };
export const NARROW_WORDS: Record<keyof Narrow, string> = { project: "Project", workflow: "Workflow", tag: "Tag", type: "Rule type", state: "State" };
export type View = { by: SectionBy; then: SectionBy | "none"; show: Narrow };

/** By Nate's words: project, then rule type, and every rule. */
export const defaultView = (): View => ({ by: "project", then: "type", show: { project: null, workflow: null, tag: null, type: null, state: null } });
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
  return { by, then, show };
}

const UNCOMMITTED = "not-committed-yet";
const OFF = "off";
export const STATES = ["draft", "accepted", UNCOMMITTED, "signed", OFF, "gone"] as const;
const isIn = (i: RulesetItem, state: string) => (state === UNCOMMITTED ? i.uncommitted || i.waiting : state === OFF ? i.off : i.state === state);

const matches = (i: RulesetItem, show: Narrow) =>
  (show.project === null || (i.labels.project ?? "") === show.project) &&
  (show.workflow === null || (i.labels.workflow ?? "") === show.workflow) &&
  (show.type === null || (i.labels.type ?? "") === show.type) &&
  (show.tag === null || i.labels.tags.includes(show.tag)) &&
  (show.state === null || isIn(i, show.state));

const valueOf = (i: RulesetItem, by: SectionBy) => (by === "state" ? i.state : (i.labels[by] ?? ""));
/** A section's name as a person reads it. A rule with none has a section that says so, and it comes first: it needs a person. */
export const sectionWords = (by: SectionBy | keyof Narrow, value: string) => (value ? (by === "tag" ? value : slugWords(value)) : `No ${(by === "tag" ? "tag" : SECTION_WORDS[by]).toLowerCase()} yet`);

export type Group = { value: string; words: string; items: RulesetItem[] };
export type Section = Group & { groups: Group[] };

/** The rules a view shows, in its sections: none first, then Nate's own order for types and states, and by name for the rest. */
export function sectionsOf(items: readonly RulesetItem[], view: View, lists: Lists): Section[] {
  const rank = (by: SectionBy, v: string) => {
    if (!v) return -1;
    const order: readonly string[] = by === "type" ? lists.type : by === "state" ? ["draft", "gone", "accepted", "signed"] : [];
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
    type: some((i) => [i.labels.type ?? ""]),
    state: STATES.filter((s) => items.some((i) => isIn(i, s))),
  };
}

/** Nothing typed or picked yet. A press of New rule with nothing in it leaves nothing in Rules. */
export const isBlank = ({ rule, labels }: { rule: Rule; labels: Labels }) =>
  !rule.id && !rule.question && rule.options.every((o) => !o.id && !o.sentence) && !labels.project && !labels.workflow && !labels.type && labels.tags.length === 0;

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
