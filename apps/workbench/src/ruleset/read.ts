// A ruleset, read from its files: rules/<id>/rule.json, the labels.json and lines.json beside one, rules/lists.json, and
// rules/yeses.json, the owner's every yes. In Nate's own checkout a press is saved in his answers first, and the engine takes it into
// rules/yeses.json: until it has, Rules says it is not committed yet. Anywhere else there are no answers, and the yeses are all.
// The same reading serves the files as the page was built, a folder's, and the hosted workbench's.
import { readRuleset as readByYeses, type RuleState as ByYeses } from "@eve-lines/rules";
import { doesOf, GITHUB_HANDLE, inOrder as yesesInOrder, type Lists as ListsFile, parseBriefOf, parseLabels, parseLines, parseLists, parseYeses, type SignedLine as LineInFile, typesOf, type Yes as Kept, wordsFingerprint } from "@eve-lines/shapes";

import { emptyRule } from "../drafts/rule-draft.ts";
import { isOwnerForm } from "../owner-forms.ts";
import { type ReadRule, readRules } from "../rules/read-rules.ts";
import { type ClosedLine, closedOf, closes } from "./closed.ts";
import { type BriefAt, FIRST_TYPES, type Labels, type Lists, noLabels, type RulesetItem, type SignedLine } from "./ruleset.ts";

/** Each file by its path from the repo's root, like rules/type/rule.json. */
export type Files = Readonly<Record<string, string>>;
export type { SignedLine };

export type Read = {
  rules: ReadRule[];
  labels: Readonly<Record<string, Labels>>;
  lists: Lists;
  listsFile: ListsFile | null;
  /** The rules with a line the owner signed. */
  signed: readonly string[];
  /** Of those, the rules whose line may file by itself. */
  fileLines: readonly string[];
  /** Each signed rule's lines: one, or one for each signed side of a Flag, yes first. A race's proposed lines are compared with them. */
  linesOf?: Readonly<Record<string, readonly SignedLine[]>>;
  /** Each accepted rule's signed lines that are not in use, and why: closed.ts. */
  closed?: Readonly<Record<string, readonly ClosedLine[]>>;
  /** What the Brief runs: rules/brief.json. */
  briefOf?: BriefAt;
  /** Each rule with a folder, by Nate's presses, and each rule whose folder is gone. */
  rulings: Readonly<Record<string, Ruling>>;
  /** The owner's yeses, oldest first, each the record of the commit that gave it: the trail, shell Part 4. Another's count for nothing. */
  yeses?: readonly Kept[];
  problems: { file: string; problem: string }[];
};

/** What Nate's presses, and the engine's records, say of a rule. */
export type Ruling = {
  accepted: boolean;
  /** Accepted by a yes the engine has not taken in. When it was pressed. */
  uncommitted: boolean;
  at: string | null;
  converted: boolean;
  off: boolean;
  waiting: boolean;
  /** A Reopen he pressed that the engine has not taken in. */
  reopening: boolean;
  noDelete: boolean;
  gone: boolean;
  /** A draft in the words Nate once accepted and took back, so writing it again loses nothing. */
  takenBack: boolean;
  /** The fingerprint of the words his newest yes accepted, which an Undo or a Delete names. */
  words: string | null;
};

/** Nate's presses, as the engine's shapes have them: docs/lanes/engine.md. */
type Saved = { question: string; rule: string; notes: string; choiceText: string; answeredAt: string; via: "save" };
export type Yes = Saved & { kind: "convert"; words: string; shown: string; choice: "accept" };
export type Ends = Saved & ({ kind: "undo-convert"; words: string; choice: "undo" } | { kind: "delete-convert"; words: string; choice: "delete" });
export type OffOn = Saved & { kind: "state"; choice: "off" | "on" };
export type Reopen = Saved & { kind: "reopen"; choice: "reopen" };
export type Answers = { kind: "lines-answers"; answers: unknown[] } & Record<string, unknown>;

/** Nate's answers, as the file holds them, or null when it is not that file. */
export function answersOf(text: string | null): Answers | null {
  try {
    const doc = JSON.parse(text ?? "null") as Answers | null;
    return doc?.kind === "lines-answers" && Array.isArray(doc.answers) ? doc : null;
  } catch {
    return null;
  }
}

const SHAPES = { convert: "convert-", "undo-convert": "undo-convert-", "delete-convert": "delete-convert-", state: "state-", reopen: "reopen-" } as const;
const CHOICES = { convert: ["accept"], "undo-convert": ["undo"], "delete-convert": ["delete"], state: ["off", "on"], reopen: ["reopen"] };
/** A press of one of these kinds, for a rule, as it must read. Anything else in the answers is not one. */
const isPress = (a: unknown): a is Press => {
  const p = a as Partial<Yes> | null;
  if (!p || typeof p.kind !== "string" || !Object.hasOwn(SHAPES, p.kind) || typeof p.rule !== "string" || typeof p.answeredAt !== "string") return false;
  return p.question === SHAPES[p.kind] + p.rule && (CHOICES[p.kind] as string[]).includes(String(p.choice)) && (["state", "reopen"].includes(p.kind) || typeof p.words === "string");
};
/** In the order they were pressed: by time, and on a tie, as they stand in the answers, as the engine reads them. */
const inOrder = <T extends { answeredAt: string }>(all: T[]): T[] => all.toSorted((a, b) => Date.parse(a.answeredAt) - Date.parse(b.answeredAt));

type Press = Yes | Ends | OffOn | Reopen;

/**
 * A yes given on the hosted workbench, as the press it was. Nate's answer on hosted-yes: one given there, signed in as the
 * owner, counts in the owner's own repo. It is on record already, so nothing waits on it, and his answers here hold none of it.
 */
function hostedPress(y: Kept): Press[] {
  if ((y as { via?: string }).via !== "hosted") return [];
  const saved = { rule: y.rule, notes: "", choiceText: "", answeredAt: y.at, via: "save" as const };
  if (y.kind === "accept") return [{ ...saved, question: `convert-${y.rule}`, kind: "convert", words: y.words, shown: y.words, choice: "accept" }];
  if (y.kind === "undo") return [{ ...saved, question: `undo-convert-${y.rule}`, kind: "undo-convert", words: y.words, choice: "undo" }];
  if (y.kind === "delete") return [{ ...saved, question: `delete-convert-${y.rule}`, kind: "delete-convert", words: y.words, choice: "delete" }];
  if (y.kind === "off" || y.kind === "on") return [{ ...saved, question: `state-${y.rule}`, kind: "state", choice: y.kind }];
  return y.kind === "reopen" ? [{ ...saved, question: `reopen-${y.rule}`, kind: "reopen", choice: "reopen" }] : [];
}

type InFile = { acceptedAt: string | null; words: string };

/** What the owner's yeses say of one rule, where they are all there is: packages/rules says what each yes comes to. */
function ownRuling(id: string, { rule, words, state, off }: ByYeses, kept: readonly Kept[]): Ruling {
  const newest = yesesInOrder(kept.filter((y) => y.rule === id)).findLast((y) => y.kind === "accept");
  const accepted = state !== "draft";
  return {
    accepted,
    uncommitted: false,
    at: accepted ? rule.acceptedAt : null,
    // One of Nate's first four, accepted on his sheet, was not converted.
    converted: accepted && (!newest?.answer || newest.answer.question === `convert-${id}`),
    off,
    waiting: false,
    reopening: false,
    noDelete: false,
    // With no folder there is nothing left to press.
    gone: false,
    takenBack: !accepted && newest?.words === words,
    words: newest?.words ?? null,
  };
}

/** What Nate's presses say of one rule, in his own checkout. `kept` is what the engine has taken in of them. */
function rulingOf(id: string, rule: InFile | null, presses: readonly Press[], kept: readonly Kept[]): Ruling {
  const taken = yesesInOrder(kept.filter((y) => y.rule === id));
  const mine = presses.filter((p) => p.rule === id);
  const line = inOrder(mine.filter((p): p is Yes | Ends => p.kind !== "state" && p.kind !== "reopen"));
  const last = line.at(-1);
  const newest = line.findLast((p): p is Yes => p.kind === "convert");
  // A yes counts only with no undo and no Delete after it, so only when it is the last of them.
  const live = last?.kind === "convert" ? last : null;
  // The yes the file was accepted by, and whether an undo or a Delete has ended it since.
  const fileYes = rule?.acceptedAt ? line.findIndex((p) => p.kind === "convert" && p.answeredAt === rule.acceptedAt) : -1;
  const ended = fileYes >= 0 && line.slice(fileYes + 1).some((p) => p.kind !== "convert");
  const inFile = !!rule?.acceptedAt && !ended;
  const uncommitted = !inFile && !!rule && live?.words === rule.words;
  const recorded = (at: string) => taken.some((y) => (y.kind === "undo" || y.kind === "delete") && y.at === at);
  const state = taken.findLast((y) => y.kind === "off" || y.kind === "on");
  const opened = taken.findLast((y) => y.kind === "reopen");
  const press = inOrder(mine.filter((p): p is OffOn => p.kind === "state")).at(-1);
  const reopened = inOrder(mine.filter((p): p is Reopen => p.kind === "reopen")).at(-1);
  // Another acceptance still stands under this one, which a Delete would take too. The engine's Delete refuses there.
  const entry = taken.findLast((y) => y.kind === "accept" || y.kind === "undo" || y.kind === "delete");
  const stands = entry?.kind === "accept" && !(entry.answer?.question === `convert-${id}` && line.some((p) => p.kind === "convert" && p.answeredAt === entry.at));
  return {
    accepted: inFile || uncommitted,
    uncommitted,
    at: inFile ? (rule?.acceptedAt ?? null) : uncommitted ? (live?.answeredAt ?? null) : null,
    converted: uncommitted || (inFile && fileYes >= 0),
    off: press?.choice === "off",
    waiting: (!!last && last.kind !== "convert" && !recorded(last.answeredAt)) || (!!press && !(state?.at === press.answeredAt && state.kind === press.choice)),
    reopening: !!reopened && opened?.at !== reopened.answeredAt,
    noDelete: stands || !newest,
    gone: !rule && live !== null,
    takenBack: !!rule && !inFile && !uncommitted && newest?.words === rule.words,
    words: newest?.words ?? null,
  };
}

/** Before anything is read: no rule, no list, and no yes. */
export const nothingRead = (): Read => ({ rules: [], labels: {}, lists: { project: [], workflow: [], type: [...FIRST_TYPES] }, listsFile: null, briefOf: null, signed: [], fileLines: [], linesOf: {}, closed: {}, rulings: {}, yeses: [], problems: [] });

/**
 * Reads it all. A file that does not fit its shape is a problem in words, and never stops the rest. A yes counts only when it
 * is the owner's: a rule someone else accepted reads as a draft, and a line someone else signed signs nothing.
 */
export async function readRuleset(files: Files, answers: Answers | null, owner: string | readonly string[]): Promise<Read> {
  // The owner by every form they are known by, a handle or a Lines account, matched as the server matches them: C12 break 7.
  const owners = typeof owner === "string" ? [owner].filter(Boolean) : owner;
  const theOwner = (signer: string | null | undefined) => isOwnerForm(owners, signer);
  const ownerFile = { github: owners.find((o) => GITHUB_HANDLE.test(o)) ?? null, ...(owners.some((o) => o.startsWith("lines:")) ? { lines: owners.find((o) => o.startsWith("lines:")) } : {}) };
  const problems: Read["problems"] = [];
  const parse = <T>(file: string, shape: (v: unknown) => T): T | null => {
    const text = files[file];
    if (text === undefined) return null;
    try {
      return shape(JSON.parse(text));
    } catch {
      problems.push({ file, problem: "It cannot be read: it does not fit its shape." });
      return null;
    }
  };
  const rules = readRules(files);
  const labels: Record<string, Labels> = {};
  const signed: string[] = [];
  const fileLines: string[] = [];
  const linesOf: Record<string, SignedLine[]> = {};
  const closed: Record<string, ClosedLine[]> = {};
  const rulings: Record<string, Ruling> = {};
  const kept = (parse("rules/yeses.json", parseYeses)?.yeses ?? []).filter((y) => theOwner(y.by));
  const presses = [...(answers?.answers ?? []).filter(isPress), ...kept.flatMap(hostedPress)];
  const byYeses = new Map((answers ? [] : (await readByYeses({ ...files, "config/owner.json": JSON.stringify(ownerFile) })).rules).map((r) => [r.id, r]));
  for (const r of rules) {
    if (!("rule" in r)) {
      problems.push({ file: r.file, problem: r.problem });
      continue;
    }
    const l = parse(`rules/${r.folder}/labels.json`, parseLabels);
    if (l) labels[r.folder] = { project: l.project, workflow: l.workflow, type: doesOf(l.type), ...(l.runs ? { runs: l.runs } : {}), tags: l.tags };
    const lines = parse(`rules/${r.folder}/lines.json`, parseLines);
    const own = byYeses.get(r.folder);
    const words = own?.words ?? (await wordsFingerprint(r.rule));
    // One press signs a rule's lines whole, so only the last press's are on record, as packages/rules has it.
    const signs = yesesInOrder(kept.flatMap((y) => (y.kind === "sign" && y.rule === r.folder ? [y] : [])));
    const last = signs.filter((y) => Date.parse(y.at) === Date.parse(signs.at(-1)?.at ?? "")).map((y) => y.line);
    const onRecord = (x: LineInFile) => last.some((y) => y.answer === x.answer && y.model === x.model && y.call === x.call && y.file === x.file && y.words === words);
    const not = closedOf({ rule: r.rule, text: files[`rules/${r.folder}/lines.json`], words, theOwner, ...(answers ? {} : { onRecord }) });
    if (not.length) closed[r.folder] = not;
    const shut = (x: LineInFile, why: (c: ClosedLine) => boolean) => not.some((c) => why(c) && c.why !== "another-rule" && (c.answer === undefined || c.answer === x.answer));
    // Signed is what the lane would open: a line it closes signs nothing, and one whose file line it shuts never files.
    const line = (!answers ? (own?.lines ?? []) : lines && !lines.madeUp ? lines.lines.filter((x) => x.rule === r.folder && theOwner(x.signedBy)) : []).filter((x) => !shut(x, closes)).map((x) => (shut(x, (c) => !closes(c)) ? { ...x, file: null } : x));
    if (line.length) signed.push(r.folder);
    if (line.length) linesOf[r.folder] = line.map((x) => ({ model: x.model, call: x.call, file: x.file, ...(x.answer ? { answer: x.answer } : {}), measuredAt: x.evidence.measuredAt })).sort((a, b) => Number(a.answer === "no") - Number(b.answer === "no"));
    // A sure no does nothing, so a Flag's no side files nothing to reopen.
    if (line.some((x) => x.file !== null && x.answer !== "no")) fileLines.push(r.folder);
    if (answers) rulings[r.folder] = rulingOf(r.folder, { acceptedAt: theOwner(r.rule.acceptedBy) ? r.rule.acceptedAt : null, words }, presses, kept);
    else if (own) rulings[r.folder] = ownRuling(r.folder, own, kept);
  }
  for (const id of new Set(presses.map((p) => p.rule))) {
    if (rules.some((r) => r.folder === id)) continue;
    const ruling = rulingOf(id, null, presses, kept);
    if (ruling.gone) rulings[id] = ruling;
  }
  const listsFile = parse("rules/lists.json", parseLists);
  const lists = listsFile ? { project: listsFile.projects, workflow: listsFile.workflows, type: typesOf(listsFile) } : { project: [], workflow: [], type: [...FIRST_TYPES] };
  return { rules, labels, lists, listsFile, briefOf: parse("rules/brief.json", parseBriefOf), signed, fileLines, linesOf, closed, rulings, yeses: yesesInOrder(kept), problems };
}

/**
 * The rules as Rules shows them, by their files and Nate's presses. By his word, Dec 9, one his yes accepts and its file does
 * not yet "says accepted, and not committed yet, both." One he converted whose folder is gone shows too, to be deleted.
 */
export function rulesOf(read: Read, owner: string): RulesetItem[] {
  const here = read.rules.flatMap((r): RulesetItem[] => {
    const ruling = read.rulings[r.folder];
    if (!("rule" in r) || !ruling) return [];
    const rule = { ...r.rule, acceptedBy: ruling.accepted ? owner : null, acceptedAt: ruling.at };
    const state = !ruling.accepted ? "draft" : read.signed.includes(r.folder) && !ruling.uncommitted ? "signed" : "accepted";
    return [{ key: `rule:${r.folder}`, rule, labels: read.labels[r.folder] ?? noLabels(), state, signedLines: state === "signed" ? read.linesOf?.[r.folder] : undefined, ...(state !== "draft" && read.closed?.[r.folder] ? { closedLines: read.closed[r.folder] } : {}), uncommitted: ruling.uncommitted, waiting: ruling.waiting || ruling.reopening, off: ruling.off && ruling.accepted, fileLine: state === "signed" && read.fileLines.includes(r.folder), converted: ruling.converted, noDelete: ruling.noDelete, madeUp: rule.madeUp === true, needs: null }];
  });
  const gone = Object.entries(read.rulings).flatMap(([id, ruling]): RulesetItem[] =>
    ruling.gone ? [{ key: `rule:${id}`, rule: { ...emptyRule(owner), id }, labels: noLabels(), state: "gone", uncommitted: false, waiting: false, off: false, converted: true, noDelete: ruling.noDelete, madeUp: false, needs: null }] : [],
  );
  return [...here, ...gone];
}
