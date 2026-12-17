import { createHash } from "node:crypto";

import { MIN_CASES, parseLines, questionCanonical, rightRateLowerBound, sameSigner } from "@eve-lines/shapes";

import type { Job, Line } from "./types.ts";

export { MIN_CASES, rightRateLowerBound };

/**
 * A fingerprint of the question as the model sees it: the instructions and
 * every option with its sentence. Any change closes the job's line. The string it hashes is built in
 * packages/shapes, questionCanonical, so a page makes the same fingerprint.
 */
export function questionFingerprint(job: Pick<Job, "instructions" | "options">): string {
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
  | "too-few-cases"
  | "too-few-cases-for-file-line";

export interface LoadedLines {
  /** Open lines by job id. A job not here returns its floor. */
  readonly open: ReadonlyMap<string, Line>;
  /** Every line that did not open, or opened with its file line shut, and why. */
  readonly closed: readonly { readonly job: string; readonly reason: ClosedReason }[];
}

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
    return { open: new Map(), closed: jobs.map((job) => ({ job: job.id, reason: "schema" as const })) };
  }
  // A lines file marked made-up is never loaded: its lines were never signed by Nate, so every rule keeps its floor.
  if (madeUp) {
    return { open: new Map(), closed: jobs.map((job) => ({ job: job.id, reason: "made-up" as const })) };
  }

  const byId = new Map(jobs.map((job) => [job.id, job]));
  const seen = new Set<string>();
  const open = new Map<string, Line>();
  const closed: { job: string; reason: ClosedReason }[] = [];

  for (const line of lines) {
    const job = byId.get(line.job);
    if (job === undefined) {
      closed.push({ job: line.job, reason: "unknown-job" });
      continue;
    }
    if (seen.has(line.job)) {
      open.delete(line.job);
      closed.push({ job: line.job, reason: "duplicate" });
      continue;
    }
    seen.add(line.job);
    // GitHub reads a handle's big and small letters as one, and a Lines account is known by its id.
    if (asking.signedBy !== undefined && !ownersOf(asking.signedBy).some((o) => sameSigner(line.signedBy, o))) {
      closed.push({ job: line.job, reason: "not-the-owners" });
      continue;
    }
    if (line.evidence.model !== line.model) {
      closed.push({ job: line.job, reason: "evidence-model-mismatch" });
      continue;
    }
    if (line.evidence.questionFingerprint !== questionFingerprint(job)) {
      closed.push({ job: line.job, reason: "question-changed" });
      continue;
    }
    if (!sameRules(line.evidence.askedWith, asking.askedWith?.[line.job] ?? [])) {
      closed.push({ job: line.job, reason: "asked-differently" });
      continue;
    }
    if (line.evidence.aboveCall.cases < MIN_CASES.call) {
      closed.push({ job: line.job, reason: "too-few-cases" });
      continue;
    }
    if (line.file !== null && (line.evidence.aboveFile?.cases ?? 0) < MIN_CASES.file) {
      closed.push({ job: line.job, reason: "too-few-cases-for-file-line" });
      open.set(line.job, { ...line, file: null });
      continue;
    }
    open.set(line.job, line);
  }
  return { open, closed };
}
