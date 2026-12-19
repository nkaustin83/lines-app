// A ruleset, read from its files: who owns it, each rule's state, and what is wrong.
import {
  inOrder,
  isOff,
  offTheLists,
  parseBriefOf,
  parseLabels,
  parseLines,
  parseLists,
  parseOrder,
  parseOwner,
  parseRule,
  parseYeses,
  reopenedTimes,
  runsInBrief,
  sameSigner,
  wordsFingerprint,
  type BriefOf,
  type Labels,
  type Lists,
  type Order,
  type Rule,
  type SignedLine,
  type Yes,
  type Yeses,
} from "@eve-lines/shapes";

import { BRIEF_OF, LISTS, NotItsShape, ORDER, OWNER, readAs, ruleFile, YESES, type Files } from "./files.ts";

export interface RuleState {
  readonly id: string;
  readonly rule: Rule;
  readonly labels: Labels | null;
  /** The fingerprint of its words as they read now. */
  readonly words: string;
  /** Accepted is by the owner. Signed is accepted, with a line of the owner's on these words. */
  readonly state: "draft" | "accepted" | "signed";
  /** True when the owner accepted it and its words changed since, so it is a draft until they accept it again. */
  readonly changedSinceAccepted: boolean;
  /** Who accepted it, when that is not the owner: to the owner it is a draft. */
  readonly acceptedBySomeoneElse: string | null;
  /**
   * The owner's signed line on the words it has now, or null. Always null for a Flag, whose lines are by side, in `lines`:
   * read `state` for whether it is signed, and never this alone.
   */
  readonly line: SignedLine | null;
  /** Every line the owner signed on the words it has now: one for a Sort or a Rate, and one for each signed side of a Flag, yes first. */
  readonly lines: readonly SignedLine[];
  /** Whether it is one the Brief runs, on each new issue. If not, it runs only when asked. */
  readonly inBrief: boolean;
  readonly off: boolean;
  /** When the owner last reopened its file line, or null. */
  readonly reopenedAt: string | null;
}

export interface Ruleset {
  /** The owner, by GitHub handle, or by Lines account when they have no handle; null until someone is. */
  readonly owner: string | null;
  /** Every form the owner is known by in config/owner.json: their handle, their Lines account, or both. */
  readonly ownerSigners: readonly string[];
  readonly rules: readonly RuleState[];
  readonly lists: Lists | null;
  readonly order: Order | null;
  readonly briefOf: BriefOf | null;
  readonly yeses: Yeses;
  /** `unread` is true when the file could not be read at all, so what it says is not in here. */
  readonly problems: readonly { readonly file: string; readonly problem: string; readonly unread?: true }[];
}

/**
 * Whether a signer is the owner: a GitHub handle, where GitHub reads big and small letters as one, or a Lines account,
 * by its id alone. `owner` is one form or every form the owner is known by. No one is the owner of a copy with none.
 */
export function isOwner(signer: string | null, owner: string | readonly string[] | null): boolean {
  if (signer === null || owner === null) return false;
  return (typeof owner === "string" ? [owner] : owner).some((o) => sameSigner(signer, o));
}

/** The owner's own form for this signer, as config/owner.json writes it, or null when the signer is not the owner. */
export function ownersFormOf(signer: string | null, ownerSigners: readonly string[]): string | null {
  return signer === null ? null : (ownerSigners.find((o) => sameSigner(signer, o)) ?? null);
}

/** Reads it all. A file that does not fit its shape is a problem in words, and never stops the rest. */
export async function readRuleset(files: Files): Promise<Ruleset> {
  const problems: { file: string; problem: string; unread?: true }[] = [];
  const read = <T>(path: string, shape: (value: unknown) => T): T | null => {
    try {
      return readAs(files, path, shape);
    } catch (error) {
      if (!(error instanceof NotItsShape)) throw error;
      problems.push({ file: path, problem: "It cannot be read: it does not fit its shape.", unread: true });
      return null;
    }
  };
  const ownerFile = read(OWNER, parseOwner);
  const ownerSigners = [ownerFile?.github, ownerFile?.lines].filter((s): s is string => typeof s === "string");
  const owner = ownerSigners[0] ?? null;
  const yeses = read(YESES, parseYeses) ?? { kind: "lines-yeses", version: 1, yeses: [] };
  // Only the owner's yes counts.
  const theirs: Yeses = { ...yeses, yeses: yeses.yeses.filter((y) => isOwner(y.by, ownerSigners)) };
  const reopened = reopenedTimes(theirs);
  const latest = <K extends Yes["kind"]>(id: string, kinds: readonly K[]) => inOrder(theirs.yeses.filter((y): y is Extract<Yes, { kind: K }> => y.rule === id && (kinds as readonly string[]).includes(y.kind))).at(-1);
  const lists = read(LISTS, parseLists);
  const briefOf = read(BRIEF_OF, parseBriefOf);
  const rules: RuleState[] = [];
  for (const path of Object.keys(files).sort()) {
    const id = /^rules\/([^/]+)\/rule\.json$/.exec(path)?.[1];
    if (id === undefined) continue;
    const rule = read(path, parseRule);
    if (rule === null) continue;
    if (rule.id !== id) {
      problems.push({ file: path, problem: `It names itself ${rule.id}, and its folder is ${id}.`, unread: true });
      continue;
    }
    const labels = read(ruleFile(id, "labels.json"), parseLabels);
    if (labels && lists) for (const off of offTheLists(labels, lists)) problems.push({ file: ruleFile(id, "labels.json"), problem: `In it, ${off}.` });
    const words = await wordsFingerprint(rule);
    // The mark in its file holds only by the owner's latest word on record, and only in the words that yes was to.
    const marked = isOwner(rule.acceptedBy, ownerSigners) && !rule.madeUp;
    const word = latest(id, ["accept", "undo", "delete"]);
    const accepted = marked && word?.kind === "accept" && word.words === words;
    const lines = read(ruleFile(id, "lines.json"), parseLines);
    // One press signs a rule's lines whole: a Sort's one, or the sides of a Flag it shows, each its own yes with one time. So
    // only the last press's hold, and a side it left out is not signed any more.
    const signs = inOrder(theirs.yeses.filter((y): y is Extract<Yes, { kind: "sign" }> => y.rule === id && y.kind === "sign"));
    const lastPress = new Map(signs.filter((y) => Date.parse(y.at) === Date.parse(signs.at(-1)?.at ?? "")).map((y) => [y.line.answer, y.line]));
    const isSigned = (l: SignedLine) => {
      const signed = lastPress.get(l.answer);
      return signed !== undefined && signed.model === l.model && signed.call === l.call && signed.file === l.file && signed.words === words;
    };
    const mine = lines && !lines.madeUp ? lines.lines.filter((l) => l.rule === id && isOwner(l.signedBy, ownerSigners) && l.evidence.questionFingerprint === words && l.evidence.model === l.model && isSigned(l)) : [];
    // Two lines for one rule, or for one side of a Flag, open neither, as the lane has it. Nor do a Flag's two sides on two models.
    const alone = (answer: SignedLine["answer"]) => {
      const of = mine.filter((l) => l.answer === answer);
      return of.length === 1 ? of : [];
    };
    const open = !accepted ? [] : rule.form === "flag" ? [...alone("yes"), ...alone("no")] : alone(undefined);
    const held = new Set(open.map((l) => `${l.model} ${l.evidence.askedAs ?? "choice"}`)).size > 1 ? [] : open;
    rules.push({
      id,
      rule,
      labels,
      words,
      state: held.length ? "signed" : accepted ? "accepted" : "draft",
      changedSinceAccepted: marked && word?.kind === "accept" && word.words !== words,
      acceptedBySomeoneElse: rule.acceptedBy !== null && !isOwner(rule.acceptedBy, ownerSigners) ? rule.acceptedBy : null,
      line: rule.form === "flag" ? null : (held[0] ?? null),
      lines: held,
      inBrief: runsInBrief(labels, briefOf),
      off: isOff(theirs, id),
      reopenedAt: reopened[id] ?? null,
    });
  }
  return { owner, ownerSigners, rules, lists, order: read(ORDER, parseOrder), briefOf, yeses, problems };
}
