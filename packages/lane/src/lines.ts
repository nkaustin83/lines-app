import { createHash } from "node:crypto";

import { formOf, MIN_CASES, parseLines, questionCanonical, rightRateLowerBound, sameSigner, WAYS } from "@eve-lines/shapes";

import type { FlagLines, Job, Line } from "./types.ts";

export { MIN_CASES, rightRateLowerBound };

/**
 * A fingerprint of the question as the model sees it: the instructions and
 * every option with its sentence. Any change closes the job's line. The string it hashes is built in
 * packages/shapes, questionCanonical, so a page makes the same fingerprint.
 */
export function questionFingerprint(job: Pick<Job, "instructions" | "options" | "form" | "list">): string {
  return `sha256:${createHash("sha256").update(questionCanonical(job)).digest("hex")}`;
}

/**
 * Parse a lines file in the frozen shape, packages/shapes' lines.json. Throws when it breaks the shape. Use in tests and
 * CI. The file says rule; inside the lane a line's rule is its job, and this is the one place one becomes the other.
 */
export function parseLinesFile(input: unknown): Line[] {
  return parseLines(input).lines.map(({ rule, ...rest }) => ({ job: rule, ...rest }));
}

export type ClosedReason =
  | "schema"
  | "made-up"
  | "unknown-job"
  | "not-the-owners"
  | "duplicate"
  | "evidence-model-mismatch"
  | "question-changed"
  | "asked-differently"
  /** A Flag's line that does not say its side, or a Sort's or a Rate's that does. */
  | "wrong-side"
  /** A Flag's two sides name two models, or two ways of asking. One call answers both, so neither opens. */
  | "sides-differ"
  | "too-few-cases"
  | "too-few-cases-for-file-line";

export interface LoadedLines {
  /** Open lines by job id. A job not here returns its floor. */
  readonly open: ReadonlyMap<string, Line>;
  /** Each Flag's open lines, by side, by job id. Kept apart from `open`, so code that knows one line a rule leaves a Flag at its floor. */
  readonly flags: ReadonlyMap<string, FlagLines>;
  /** Every line that did not open, or opened with its file line shut, and why. `answer` is the side, for a Flag's. */
  readonly closed: readonly { readonly job: string; readonly reason: ClosedReason; readonly answer?: "yes" | "no" }[];
}

/** A rule's open lines, whatever its type, as decide and band take them, or null for its floor. */
export const linesOf = (loaded: Pick<LoadedLines, "open" | "flags">, id: string): Line | FlagLines | null => loaded.flags.get(id) ?? loaded.open.get(id) ?? null;

/** How each rule is asked at run time: the other rules asked in the same call. A rule not named is asked alone. */
export interface Asking {
  readonly askedWith?: Readonly<Record<string, readonly string[]>>;
  /**
   * The owner, in one form or every form config/owner.json gives: a GitHub handle, a Lines account, or both. When named, a
   * line someone else signed never opens, and one the owner signed in any of their forms does: planning's call, Dec 17,
   * break 7. Null, or no form, is a copy no one owns yet, where none does.
   */
  readonly signedBy?: string | readonly string[] | null;
}

const ownersOf = (owner: string | readonly string[] | null): readonly string[] => (owner === null ? [] : typeof owner === "string" ? [owner] : owner);

const sameRules = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id) => b.includes(id));

/**
 * Load the lines for a set of jobs. Never throws: a broken file closes every
 * line, so every job returns its floor and the agent still works. A line opens
 * only if its rule is asked at run time the way it was asked when it was measured.
 */
export function loadLines(input: unknown, jobs: readonly Job[], asking: Asking = {}): LoadedLines {
  let lines: Line[];
  let madeUp: boolean;
  try {
    lines = parseLinesFile(input);
    madeUp = parseLines(input).madeUp === true;
  } catch {
    return { open: new Map(), flags: new Map(), closed: jobs.map((job) => ({ job: job.id, reason: "schema" as const })) };
  }
  // A lines file marked made-up is never loaded: its lines were never signed by Nate, so every rule keeps its floor.
  if (madeUp) {
    return { open: new Map(), flags: new Map(), closed: jobs.map((job) => ({ job: job.id, reason: "made-up" as const })) };
  }

  const byId = new Map(jobs.map((job) => [job.id, job]));
  const seen = new Set<string>();
  const open = new Map<string, Line>();
  const closed: { job: string; reason: ClosedReason; answer?: "yes" | "no" }[] = [];
  // One line for each rule, and for a Flag one for each side.
  const keyOf = (line: Line) => (line.answer === undefined ? line.job : `${line.job}/${line.answer}`);
  const shut = (line: Line, reason: ClosedReason) => closed.push({ job: line.job, reason, ...(line.answer === undefined ? {} : { answer: line.answer }) });

  for (const line of lines) {
    const key = keyOf(line);
    const job = byId.get(line.job);
    if (job === undefined) {
      shut(line, "unknown-job");
      continue;
    }
    if (seen.has(key)) {
      open.delete(key);
      shut(line, "duplicate");
      continue;
    }
    seen.add(key);
    // GitHub reads a handle's big and small letters as one, and a Lines account is known by its id.
    if (asking.signedBy !== undefined && !ownersOf(asking.signedBy).some((o) => sameSigner(line.signedBy, o))) {
      shut(line, "not-the-owners");
      continue;
    }
    if ((line.answer !== undefined) !== (job.form === "flag")) {
      shut(line, "wrong-side");
      continue;
    }
    if (line.evidence.model !== line.model) {
      shut(line, "evidence-model-mismatch");
      continue;
    }
    if (line.evidence.questionFingerprint !== questionFingerprint(job)) {
      shut(line, "question-changed");
      continue;
    }
    if (!sameRules(line.evidence.askedWith, asking.askedWith?.[line.job] ?? []) || !WAYS[formOf(job)].includes(line.evidence.askedAs ?? "choice")) {
      shut(line, "asked-differently");
      continue;
    }
    if (line.evidence.aboveCall.cases < MIN_CASES.call) {
      shut(line, "too-few-cases");
      continue;
    }
    if (line.file !== null && (line.evidence.aboveFile?.cases ?? 0) < MIN_CASES.file) {
      shut(line, "too-few-cases-for-file-line");
      open.set(key, { ...line, file: null });
      continue;
    }
    open.set(key, line);
  }

  const flags = new Map<string, FlagLines>();
  for (const job of jobs.filter((j) => j.form === "flag")) {
    const [yes, no] = (["yes", "no"] as const).map((side) => open.get(`${job.id}/${side}`) ?? null) as [Line | null, Line | null];
    open.delete(`${job.id}/yes`);
    open.delete(`${job.id}/no`);
    const one = yes ?? no;
    if (one === null) continue;
    const askedAs = one.evidence.askedAs ?? "choice";
    if (yes !== null && no !== null && (yes.model !== no.model || askedAs !== (no.evidence.askedAs ?? "choice") || yes.zeroDataRetention !== no.zeroDataRetention)) {
      shut(yes, "sides-differ");
      shut(no, "sides-differ");
      continue;
    }
    const { model, zeroDataRetention, exemptionSignedBy } = one;
    flags.set(job.id, { job: job.id, model, zeroDataRetention, ...(exemptionSignedBy === undefined ? {} : { exemptionSignedBy }), askedAs, yes, no });
  }
  return { open, flags, closed };
}
