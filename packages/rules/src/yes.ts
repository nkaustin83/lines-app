// What a yes changes. Each takes the ruleset's files and a yes, and gives back the new files and a commit message, or why
// not, in plain words. Nothing here writes: the place it is called from does, through one of the adapters.
//
// A yes is only ever the owner's. Nothing gives one for them, and nothing here is called by a model.
import {
  doesOf,
  formOf,
  inOrder,
  MIN_CASES,
  parseLabels,
  parseLines,
  parseLists,
  parseRule,
  parseYeses,
  typesOf,
  WAYS,
  wordsFingerprint,
  type Labels,
  type Rule,
  type SignedLine,
  type Yes,
  type Yeses,
} from "@eve-lines/shapes";

import { briefRulesSource } from "./brief.ts";
import { asText, GENERATED, isId, LISTS, NotItsShape, readAs, ruleFile, sameText, textOf, withChange, YESES, type Files, type NewFiles } from "./files.ts";
import { isOwner, ownersFormOf, readRuleset, type Ruleset, type RuleState } from "./ruleset.ts";

/** A line as a race proposes it: lines.json's, with no one's signature on it. */
export type UnsignedLine = Omit<SignedLine, "signedBy" | "signedAt">;

export type Ask =
  /** `words` is the fingerprint of the words the owner read. */
  | { readonly kind: "accept" | "undo" | "delete"; readonly rule: string; readonly words: string }
  | { readonly kind: "sign"; readonly rule: string; readonly line: UnsignedLine }
  /** A Flag's: the sides the owner signs, one or both, each with its `answer`. They become the rule's lines whole, so a side left out is not signed any more. */
  | { readonly kind: "sign"; readonly rule: string; readonly lines: readonly UnsignedLine[] }
  | { readonly kind: "off" | "on" | "reopen"; readonly rule: string };

export interface Given {
  /** Who gives it: their GitHub handle. It counts only when they are the owner. */
  readonly by: string;
  /** When, with its offset. */
  readonly at: string;
  /** The rule's name, as the owner typed it. Signing needs it: Nate's pick 19. */
  readonly typed?: string;
  /** "hosted" when it is given on the hosted workbench, by someone signed in with GitHub. */
  readonly via?: Yes["via"];
  /**
   * With "hosted": the server matched who pressed by GitHub's number for the handle, or by a Lines account's id, and not by
   * the letters of a handle, which another person can take once it is given up. A yes from the web without it counts for no one.
   */
  readonly proved?: boolean;
  /** Only where the yes was read from a saved answer. */
  readonly answer?: Yes["answer"];
}

export type Result =
  | { readonly ok: true; readonly files: NewFiles; readonly message: string }
  /** `stale` is true when what the owner read has changed since: read it again, and ask again. */
  | { readonly ok: false; readonly why: string; readonly stale?: true };

const no = (why: string): Result => ({ ok: false, why });
const staleNow = (why: string): Result => ({ ok: false, why, stale: true });

export const NOT_PROVED = "A yes from the web counts only where Lines matched the owner by their GitHub number or their Lines account, and not by the letters of a handle alone. Nothing changed.";
/** A yes from the web needs the server's word that it proved who pressed. One on this machine, or from a saved answer, does not. */
export const provedEnough = (given: { readonly via?: string | undefined; readonly proved?: boolean | undefined }): boolean => given.via !== "hosted" || given.proved === true;

/** The owner's own form, as config/owner.json writes it, when this yes is theirs, or why it does not count. */
function theirs(set: Ruleset, given: Given): { by: string } | { why: string } {
  if (set.owner === null) return { why: "No one owns this copy yet, so no yes counts. Run lines init, and say who does." };
  if (!provedEnough(given)) return { why: NOT_PROVED };
  const by = ownersFormOf(given.by, set.ownerSigners);
  if (by === null) return { why: `Only ${set.owner} gives a yes here, and this one is ${given.by}'s.` };
  if (Number.isNaN(Date.parse(given.at))) return { why: "The yes has no time." };
  return { by };
}

/** Adds yeses at the end of the record: one, or for a Flag signed on both sides, one for each. */
function withYes(files: Files, ...yes: Yes[]): NewFiles {
  const kept: Yeses = readAs(files, YESES, parseYeses) ?? { kind: "lines-yeses", version: 1, yeses: [] };
  return { [YESES]: asText(parseYeses({ ...kept, yeses: [...kept.yeses, ...yes] })) };
}

/** The change, with the Brief's list written again when this copy has a Brief and the change moves it. */
async function done(files: Files, change: NewFiles, message: string): Promise<Result> {
  const listed = textOf(files, GENERATED);
  if (listed === undefined) return { ok: true, files: change, message };
  const source = await briefRulesSource(withChange(files, change));
  return { ok: true, files: sameText(listed, source) ? change : { ...change, [GENERATED]: source }, message };
}

/** The line whose file line the undo guard can shut, and the owner can reopen: a Flag's yes side, since a sure no does nothing. */
export const fileLineOf = (state: Pick<RuleState, "rule" | "lines">): SignedLine | null => state.lines.find((l) => l.file !== null && l.answer !== "no") ?? null;

/** Why these are not this rule's lines, whole: one for a Sort or a Rate, and for a Flag its yes side, its no side, or both, of one race. */
function notWhole(state: RuleState, lines: readonly UnsignedLine[]): string | null {
  const { id, rule } = state;
  const form = formOf(rule);
  if (form !== "flag") return lines.length === 1 && lines[0]?.answer === undefined ? null : `${id} has one pair of lines, and no sides.`;
  if (lines.length === 0) return `Say which side of ${id} you sign: yes, no, or both.`;
  if (lines.some((l) => l.answer === undefined)) return `${id} is a Flag, so each of its lines says which side it is for: yes or no.`;
  if (new Set(lines.map((l) => l.answer)).size !== lines.length) return `A side of ${id} is there twice.`;
  const of = (l: UnsignedLine) => JSON.stringify([l.model, l.evidence.askedAs ?? "choice", l.zeroDataRetention, l.evidence.measuredAt]);
  return new Set(lines.map(of)).size === 1 ? null : `${id}'s two sides are from two races. One call answers both, so sign them from one.`;
}

/** Why this line may not be signed, or null. */
function notSignable(state: RuleState, line: UnsignedLine, given: Given, owners: readonly string[]): Result | null {
  const { id, rule, words } = state;
  if (given.typed?.trim().toLowerCase() !== id) return no(`To sign, type the rule's name, ${id}.`);
  if (line.rule !== id) return no(`These lines are ${line.rule}'s, not ${id}'s.`);
  if (line.evidence.questionFingerprint !== words) return staleNow(`${id}'s question or an option's sentence changed after these lines were measured. Race it again.`);
  if (line.evidence.model !== line.model) return no(`These lines are for ${line.model}, and they were measured on ${line.evidence.model}. Race it again.`);
  if (!WAYS[formOf(rule)].includes(line.evidence.askedAs ?? "choice")) return no(`These lines were measured by asking ${id} in a way its type is never asked. Race it again.`);
  const side = line.answer === undefined ? "" : `, on the ${line.answer} side`;
  // Below these, the lane would never open the line, so a signature on it would say what is not so.
  if (line.evidence.aboveCall.cases < MIN_CASES.call) return no(`${line.evidence.aboveCall.cases} cases sit above the call line${side}, and it needs ${MIN_CASES.call}.`);
  if (line.file !== null) {
    // A sure no does nothing, so it needs no undo, and reaches nothing.
    if (line.answer !== "no" && !rule.undo) return no(`${id} cannot be undone, so it never files, and it can have no file line.`);
    if (line.answer !== "no" && rule.outsideEffect) return no(`${id} reaches outside, so it never files, and it can have no file line.`);
    const above = line.evidence.aboveFile?.cases ?? 0;
    if (above < MIN_CASES.file) return no(`${above} cases sit above the file line${side}, and it needs ${MIN_CASES.file}.`);
  }
  // The exception is the owner's in any form they are known by: one made as their Lines account counts when they sign by GitHub.
  if (!line.zeroDataRetention && !isOwner(line.exemptionSignedBy ?? null, owners)) return no(`${line.model} keeps what it is sent. It runs only by an exception the owner makes: lines except ${line.rule} --model ${line.model}.`);
  // A yes may be timed to the second, and a race to the thousandth, so one given in the second a race ended came after it.
  const at = Math.floor(Date.parse(given.at) / 1000) * 1000 + 999;
  if (Date.parse(line.evidence.measuredAt) > at) return no("These lines were measured after this yes was given.");
  if (Date.parse(rule.acceptedAt ?? "") > at) return no(`This yes came before ${id} was accepted. Sign it again.`);
  return null;
}

const sameLine = (a: SignedLine, b: UnsignedLine) => {
  const { signedBy: _by, signedAt: _at, ...unsigned } = a;
  const sorted = (v: unknown): unknown => (v !== null && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : 1)).map(([k, w]) => [k, sorted(w)])) : v);
  return JSON.stringify(sorted(unsigned)) === JSON.stringify(sorted(b));
};

/** What a yes changes, or why it does not count. */
export async function giveYes(files: Files, ask: Ask, given: Given): Promise<Result> {
  try {
    const set = await readRuleset(files);
    const who = theirs(set, given);
    if ("why" in who) return no(who.why);
    const { by } = who;
    const id = ask.rule;
    if (!isId(id)) return no(`${id} is not a rule's name.`);
    const state = set.rules.find((r) => r.id === id);
    if (!state) return no(`There is no rule ${id} here that can be read.`);
    const { rule } = state;
    if (rule.madeUp) return no(`${id} is a made-up example. A made-up rule never runs.`);
    if ("words" in ask && ask.words !== state.words) return staleNow(`${id}'s words changed since you read them. Read them again.`);

    const draft = state.state === "draft";
    // A yes counts by its time. One from before the last of its kind would say it counts, and change nothing.
    const kin = [["off", "on"], ["accept", "undo", "delete"], ["sign"], ["reopen"]].find((k) => k.includes(ask.kind)) ?? [];
    const before = inOrder(set.yeses.yeses.filter((y) => y.rule === id && isOwner(y.by, set.ownerSigners) && kin.includes(y.kind))).at(-1);
    if (before && Date.parse(given.at) < Date.parse(before.at)) return no(`This yes is from before your last one, at ${before.at}. Check this computer's clock, and give it again.`);
    const base = { rule: id, by, at: given.at, ...(given.via ? { via: given.via } : {}), ...(given.answer ? { answer: given.answer } : {}) };
    const put = (change: NewFiles, yes: Yes | Yes[], what: string) => done(files, { ...withYes(files, ...[yes].flat()), ...change }, `rules/${id}: ${what}, by ${by} at ${given.at}`);

    switch (ask.kind) {
      case "accept": {
        if (!draft) return no(`${id} is accepted already, in these words.`);
        if (!state.labels) return no(`${id} has no labels.json, so nothing knows which project runs it. Save it again, with its labels.`);
        const wrong = set.problems.find((p) => p.file === ruleFile(id, "labels.json"));
        if (wrong) return no(`${wrong.file}: ${wrong.problem}`);
        return await put({ [ruleFile(id, "rule.json")]: asText(parseRule({ ...rule, acceptedBy: by, acceptedAt: given.at })) }, { kind: "accept", ...base, words: ask.words }, "accepted");
      }
      case "sign": {
        if (draft) return no(`${id} is a draft. Accept it before you sign its lines.`);
        // Yes first, as the files and the screens have it.
        const asked = [...("lines" in ask ? ask.lines : [ask.line])].sort((a, b) => Number(a.answer === "no") - Number(b.answer === "no"));
        for (const line of asked) {
          const why = notSignable(state, line, given, set.ownerSigners);
          if (why) return why;
        }
        const part = notWhole(state, asked);
        if (part) return no(part);
        if (state.lines.length === asked.length && asked.every((l, i) => sameLine(state.lines[i] as SignedLine, l))) return no(`${id}'s lines are signed already, these ones.`);
        const signed = asked.map((l): SignedLine => ({ ...l, signedBy: by, signedAt: new Date(given.at).toISOString() }));
        const next = parseLines({ version: 1, lines: signed });
        const says = (l: SignedLine) => `${l.answer === undefined ? "" : `on ${l.answer}, `}a call line at ${l.call}, ${l.file === null ? "no file line" : `a file line at ${l.file}`}`;
        const yeses = signed.map(({ answer, model, call, file }): Yes => ({ kind: "sign", ...base, line: { model, call, file, words: state.words, ...(answer === undefined ? {} : { answer }) } }));
        return await put({ [ruleFile(id, "lines.json")]: asText(next) }, yeses, `signed for ${signed[0]?.model}, ${signed.map(says).join("; ")}`);
      }
      case "off":
        if (draft) return no(`${id} is a draft. Nothing runs it, so there is nothing to turn off.`);
        if (state.off) return no(`${id} is off already.`);
        return await put({}, { kind: "off", ...base }, "off");
      case "on":
        if (!state.off) return no(`${id} is on already.`);
        return await put({}, { kind: "on", ...base }, "on");
      case "reopen":
        if (fileLineOf(state) === null) return no(`${id} has no signed file line to reopen.`);
        return await put({}, { kind: "reopen", ...base }, "its file line reopened");
      case "undo":
        if (draft) return no(`${id} is a draft already.`);
        return await put({ [ruleFile(id, "rule.json")]: asText(parseRule({ ...rule, acceptedBy: null, acceptedAt: null })) }, { kind: "undo", ...base, words: ask.words }, "back to a draft");
      case "delete": {
        const out = Object.fromEntries(Object.keys(files).filter((p) => p.startsWith(`rules/${id}/`)).map((p) => [p, null]));
        return await put(out, { kind: "delete", ...base, words: ask.words }, "deleted");
      }
    }
  } catch (error) {
    return no(wordsFor(error));
  }
}

/** A file that does not fit its shape is said in words. Anything else is a fault of ours, and is thrown. */
function wordsFor(error: unknown): string {
  if (error instanceof NotItsShape) return error.message;
  if (error instanceof Error && error.name === "ZodError") {
    const first = (error as Error & { issues?: { path: PropertyKey[]; message: string }[] }).issues?.[0];
    return `It does not fit its shape${first ? `: ${first.path.join(".")}${first.path.length ? ", " : ""}${first.message}` : ""}.`;
  }
  throw error;
}

const EMPTY_LISTS = { kind: "lines-lists", version: 1, about: "Each rule's labels.json picks its project, workflow, and type from these.", projects: [], workflows: [], types: ["label", "route", "mark"] };

/**
 * A rule's words and labels, saved as a draft. A new project, workflow, or type goes on the lists. Saving over an
 * accepted rule makes it a draft, unless nothing about the rule changed but its labels.
 */
export async function saveDraft(files: Files, { rule, labels }: { readonly rule: unknown; readonly labels: unknown }): Promise<Result> {
  try {
    const draft: Rule = parseRule({ ...(rule as object), acceptedBy: null, acceptedAt: null });
    if (draft.madeUp) return no(`${draft.id} is marked made up. A made-up rule never runs.`);
    const beside: Labels = parseLabels(labels);
    if (beside.madeUp) return no(`${draft.id}'s labels are marked made up.`);
    const before = readAs(files, ruleFile(draft.id, "rule.json"), parseRule);
    const same = before !== null && JSON.stringify({ ...before, acceptedBy: null, acceptedAt: null }) === JSON.stringify(draft);

    const lists = readAs(files, LISTS, parseLists) ?? parseLists(EMPTY_LISTS);
    const next = parseLists({
      ...lists,
      projects: [...new Set([...lists.projects, beside.project])],
      workflows: [...new Set([...lists.workflows, beside.workflow])],
      // "flag" on a list from before is "mark", so neither is added beside the other.
      types: typesOf(lists).includes(doesOf(beside.type)) ? lists.types : [...lists.types, beside.type],
    });
    const change: Record<string, string> = { [ruleFile(draft.id, "rule.json")]: asText(same ? before : draft), [ruleFile(draft.id, "labels.json")]: asText(beside) };
    if (JSON.stringify(next) !== JSON.stringify(lists) || textOf(files, LISTS) === undefined) change[LISTS] = asText(next);
    return await done(files, change, `rules/${draft.id}: a draft`);
  } catch (error) {
    return no(wordsFor(error));
  }
}

/** A draft and its accept, in one: one press accepts. */
export async function convert(files: Files, one: { readonly rule: unknown; readonly labels: unknown }, given: Given): Promise<Result> {
  const who = theirs(await readRuleset(files), given);
  if ("why" in who) return no(who.why);
  const saved = await saveDraft(files, one);
  if (!saved.ok) return saved;
  const { id } = one.rule as Rule;
  const rule = parseRule(JSON.parse(saved.files[ruleFile(id, "rule.json")] as string));
  const accepted = await giveYes(withChange(files, saved.files), { kind: "accept", rule: id, words: await wordsFingerprint(rule) }, given);
  return accepted.ok ? { ok: true, files: { ...saved.files, ...accepted.files }, message: accepted.message } : accepted;
}
