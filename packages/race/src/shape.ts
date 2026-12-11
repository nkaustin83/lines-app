// What a race writes down: its run. Numbers, picks, and each case's name, and never a case's words. A page may read this
// file, so it imports nothing of Node. It is not frozen.
import { EvidenceSchema, rightRateLowerBound, type SignedLine } from "@eve-lines/shapes";
import { z } from "zod";

import { linesFor, type Point } from "./propose.ts";

const reading = z.enum(["rate", "lowest"]);
const share = z.number().min(0).max(1);
const usd = z.number().nonnegative();

/** lines.json's line, with no one's signature on it. */
export type UnsignedLine = Omit<SignedLine, "signedBy" | "signedAt">;
const UnsignedLineSchema = z
  .object({
    rule: z.string(),
    model: z.string(),
    call: share,
    file: share.nullable(),
    zeroDataRetention: z.boolean(),
    exemptionSignedBy: z.string().optional(),
    evidence: EvidenceSchema,
  })
  .strict();

export const RaceRunSchema = z
  .object({
    kind: z.literal("lines-race-run"),
    version: z.literal(1),
    rule: z.string(),
    /** The fingerprint of the words it asked. */
    words: z.string().regex(/^sha256:[a-f0-9]{64}$/),
    /** Whether the rule may file at all: it can be undone, and reaches nothing outside. */
    mayFile: z.boolean(),
    /** Options that never file, at any score: they say nothing of where a file line goes. */
    askOnly: z.array(z.string()),
    ranAt: z.iso.datetime(),
    from: z.enum(["public", "private", "made-up"]),
    /** Cases for each option. */
    cases: z.record(z.string(), z.number().int().nonnegative()),
    targets: z.object({ call: share, file: share, callReading: reading, fileReading: reading }).strict(),
    capUsd: usd,
    estimateUsd: usd,
    spentUsd: usd,
    /** Answers whose bill the gateway never sent, so they are not in what was spent. */
    unbilled: z.number().int().nonnegative(),
    /** Why it stopped before the end, or null. */
    stopped: z.string().nullable(),
    models: z.array(
      z
        .object({
          id: z.string(),
          zeroDataRetention: z.boolean(),
          /** Cases it was asked, and of them, the ones that failed: no answer came back. */
          asked: z.number().int().nonnegative(),
          failed: z.number().int().nonnegative(),
          right: z.number().int().nonnegative(),
          /** Right, of the cases that did not fail. Null when there are none. */
          rightRate: share.nullable(),
          /** The lowest that rate could really be. */
          lowestRate: share.nullable(),
          spentUsd: usd,
          /** The two lines it would propose, or null, and why. */
          line: UnsignedLineSchema.nullable(),
          why: z.string().nullable(),
        })
        .strict(),
    ),
    rows: z.array(
      z
        .object({
          case: z.string(),
          model: z.string(),
          truth: z.string(),
          pick: z.string().nullable(),
          p: share.nullable(),
          usd: usd.nullable(),
          ms: z.number().nonnegative(),
          /** Which model said it answered. */
          answeredBy: z.string().nullable(),
          error: z.string().nullable(),
        })
        .strict(),
    ),
  })
  .strict();

export type RaceRun = z.infer<typeof RaceRunSchema>;
export type Raced = RaceRun["models"][number];

export const parseRaceRun = (input: unknown): RaceRun => RaceRunSchema.parse(input);

/** A race where more than this share of calls failed proposes nothing: what came back may not be what it would say. */
const MOST_FAILED = 0.1;

/** How one model did, from its rows: the numbers, and the two lines they propose. Made the same from a run read back. */
export function readRows(run: Omit<RaceRun, "models">, model: { readonly id: string; readonly zeroDataRetention: boolean; readonly exemptionSignedBy?: string | undefined }, report: string): Raced {
  const rows = run.rows.filter((r) => r.model === model.id);
  const answered = rows.filter((r) => r.error === null);
  const right = answered.filter((r) => r.pick === r.truth).length;
  const points: Point[] = answered.flatMap((r) => (r.pick !== null && r.p !== null ? [{ p: r.p, right: r.pick === r.truth, files: !run.askOnly.includes(r.pick) }] : []));
  const base = {
    id: model.id,
    zeroDataRetention: model.zeroDataRetention,
    asked: rows.length,
    failed: rows.length - answered.length,
    right,
    rightRate: answered.length ? right / answered.length : null,
    lowestRate: answered.length ? rightRateLowerBound(right, answered.length) : null,
    spentUsd: rows.reduce((sum, r) => sum + (r.usd ?? 0), 0),
  };
  const none = (why: string): Raced => ({ ...base, line: null, why });
  if (answered.length === 0) return none(rows.length ? `No call answered: ${rows[0]?.error}.` : "It was not asked.");
  // The Brief floors an answer from any model but the one its line names, so a line for a name that stands for another never opens.
  const other = answered.find((r) => r.answeredBy !== model.id)?.answeredBy;
  if (other !== undefined) return none(other === null ? "It did not say which model answered." : `It answered as ${other}. Race that name instead.`);
  if (base.failed / rows.length > MOST_FAILED) return none(`${base.failed} of ${rows.length} calls failed, too many to draw a line from.`);
  const lines = linesFor({ olderPts: points, mayFile: run.mayFile, targets: run.targets });
  if (lines === null) return none(`No line reaches ${Math.round(run.targets.call * 100)} percent right with enough cases above it.`);
  return {
    ...base,
    line: {
      rule: run.rule,
      model: model.id,
      call: lines.call,
      file: lines.file,
      zeroDataRetention: model.zeroDataRetention,
      ...(model.exemptionSignedBy === undefined ? {} : { exemptionSignedBy: model.exemptionSignedBy }),
      evidence: {
        model: model.id,
        questionFingerprint: run.words,
        cases: answered.length,
        rightRate: Number((right / answered.length).toFixed(4)),
        aboveCall: lines.aboveCall,
        aboveFile: lines.aboveFile,
        askedWith: [],
        report,
        measuredAt: run.ranAt,
      },
    },
    why: null,
  };
}

const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
};

/**
 * The line a run proposes for a model, to sign. It is worked out again from the run's own rows, so a line changed after
 * the race is refused. What the rule says now is checked when it is signed.
 */
export function lineToSign(run: RaceRun, model: string): { readonly line: UnsignedLine } | { readonly why: string } {
  const raced = run.models.find((m) => m.id === model);
  if (!raced) return { why: `${model} was not in that race.` };
  if (raced.line === null) return { why: `That race proposes no lines for ${model}. ${raced.why ?? ""}`.trim() };
  const { models: _m, ...rest } = run;
  const again = readRows(rest, { id: raced.id, zeroDataRetention: raced.zeroDataRetention, exemptionSignedBy: raced.line.exemptionSignedBy }, raced.line.evidence.report);
  if (!same(again.line, raced.line)) return { why: `The lines for ${model} changed since the race. Race it again.` };
  return { line: raced.line };
}
