// What a race writes down: its run. Numbers, picks, and each case's name, and never a case's words. A page may read this
// file, so it imports nothing of Node. It is not frozen.
import { ASKED_AS, EvidenceSchema, rightRateLowerBound, type AskedAs, type SignedLine } from "@eve-lines/shapes";
import { z } from "zod";

import { ANSWERS, missedYeses, missesOf, sideOf, type Answer } from "./forms.ts";
import { linesFor, type Lines, type Point } from "./propose.ts";

const reading = z.enum(["rate", "lowest"]);
const share = z.number().min(0).max(1);
const usd = z.number().nonnegative();

/** lines.json's line, with no one's signature on it. */
export type UnsignedLine = Omit<SignedLine, "signedBy" | "signedAt">;
const UnsignedLineSchema = z
  .object({
    rule: z.string(),
    answer: z.enum(ANSWERS).optional(),
    model: z.string(),
    call: share,
    file: share.nullable(),
    zeroDataRetention: z.boolean(),
    exemptionSignedBy: z.string().optional(),
    evidence: EvidenceSchema,
  })
  .strict();

const count = z.number().int().nonnegative();
/** One side of a Flag, from one model: the cases it answered that way, and the lines they propose. */
const SideSchema = z
  .object({
    cases: count,
    right: count,
    rightRate: share.nullable(),
    lowestRate: share.nullable(),
    line: UnsignedLineSchema.nullable(),
    why: z.string().nullable(),
    /** About how many more cases answered this way its call line, and its file line, want. 0 where it has one. Null where more like these would not do it, or it may have none. */
    callWants: count.nullable(),
    fileWants: count.nullable(),
  })
  .strict();

/** The race whose cases this one used, and how the two did on the cases both answered, for each model in both. */
const SameAsSchema = z
  .object({
    rule: z.string(),
    ranAt: z.iso.datetime(),
    /** Cases of that race left out of this one: the issue is gone, moved, or could not be read. */
    left: count,
    models: z.array(z.object({ id: z.string(), cases: count, right: count, wasRight: count }).strict()),
  })
  .strict();

export const RaceRunSchema = z
  .object({
    kind: z.literal("lines-race-run"),
    version: z.literal(1),
    rule: z.string(),
    /** The rule's type, when it is a Flag or a Rate. Absent means a Sort. */
    form: z.enum(["flag", "rate"]).optional(),
    /** A Rate's levels, lowest first: `cases` is a record, which puts names that look like numbers in number order. */
    levels: z.array(z.string()).optional(),
    /** The race whose cases it used, when it used one's. */
    sameAs: SameAsSchema.optional(),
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
          /** How it was asked a Flag or a Rate. A Sort is always asked as a choice, and does not say. */
          askedAs: z.enum(ASKED_AS).optional(),
          /** Cases it was asked, and of them, the ones that failed: no answer came back. */
          asked: z.number().int().nonnegative(),
          failed: z.number().int().nonnegative(),
          right: z.number().int().nonnegative(),
          /** Right, of the cases that did not fail. Null when there are none. */
          rightRate: share.nullable(),
          /** The lowest that rate could really be. */
          lowestRate: share.nullable(),
          spentUsd: usd,
          /** The two lines it would propose, or null, and why. Always null for a Flag, whose lines are in `sides`. */
          line: UnsignedLineSchema.nullable(),
          why: z.string().nullable(),
          /** A Flag's two sides. */
          sides: z.object({ yes: SideSchema, no: SideSchema }).strict().optional(),
          /** How many real yeses a sure no would have let past, or null where the no side has no file line. Which ones: missedYesesOf. */
          letPast: count.nullable().optional(),
          /** A Rate's wrong answers, by how far and which way. Low is under the right level. */
          misses: z.object({ oneLow: count, oneHigh: count, moreLow: count, moreHigh: count }).strict().optional(),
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
          /** Where a Rate's answer sat on its scale, from 0, the lowest level. */
          place: z.number().nullable().optional(),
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

/** A model as readRows takes it: what it is, and how it was asked. */
interface Asked {
  readonly id: string;
  readonly zeroDataRetention: boolean;
  readonly exemptionSignedBy?: string | undefined;
  readonly askedAs?: AskedAs | undefined;
}

/** Whether a row's model was right. A call that failed was neither right nor wrong. A race's totals and its replay count by this. */
export const isRight = (r: Pick<RaceRun["rows"][number], "error" | "pick" | "truth">): boolean => r.error === null && r.pick === r.truth;

/** How one model did, from its rows: the numbers, and the lines they propose. Made the same from a run read back. */
export function readRows(run: Omit<RaceRun, "models">, model: Asked, report: string): Raced {
  const rows = run.rows.filter((r) => r.model === model.id);
  const answered = rows.filter((r) => r.error === null);
  const right = answered.filter(isRight).length;
  const points: Point[] = answered.flatMap((r) => (r.pick !== null && r.p !== null ? [{ p: r.p, right: r.pick === r.truth, files: !run.askOnly.includes(r.pick) }] : []));
  const base = {
    id: model.id,
    zeroDataRetention: model.zeroDataRetention,
    ...(run.form === undefined || model.askedAs === undefined ? {} : { askedAs: model.askedAs }),
    asked: rows.length,
    failed: rows.length - answered.length,
    right,
    rightRate: answered.length ? right / answered.length : null,
    lowestRate: answered.length ? rightRateLowerBound(right, answered.length) : null,
    spentUsd: rows.reduce((sum, r) => sum + (r.usd ?? 0), 0),
    ...(run.form === "rate" ? { misses: missesOf(answered, run.levels ?? []) } : {}),
  };
  const none = (why: string): Raced => ({ ...base, line: null, why });
  if (answered.length === 0) return none(rows.length ? `No call answered: ${rows[0]?.error}.` : "It was not asked.");
  // The Brief floors an answer from any model but the one its line names, so a line for a name that stands for another never opens.
  const other = answered.find((r) => r.answeredBy !== model.id)?.answeredBy;
  if (other !== undefined) return none(other === null ? "It did not say which model answered." : `It answered as ${other}. Race that name instead.`);
  if (base.failed / rows.length > MOST_FAILED) return none(`${base.failed} of ${rows.length} calls failed, too many to draw a line from.`);
  if (answered.length > 0 && points.length === 0) return none("It gave no probability with any answer, so nothing could be held to a line.");
  /** A line as it would be signed, from the cases it was measured on. */
  const proposed = (at: Lines, measured: { readonly cases: number; readonly right: number }, answer?: Answer): UnsignedLine => ({
    rule: run.rule,
    ...(answer === undefined ? {} : { answer }),
    model: model.id,
    call: at.call,
    file: at.file,
    zeroDataRetention: model.zeroDataRetention,
    ...(model.exemptionSignedBy === undefined ? {} : { exemptionSignedBy: model.exemptionSignedBy }),
    evidence: {
      model: model.id,
      questionFingerprint: run.words,
      cases: measured.cases,
      rightRate: Number((measured.right / measured.cases).toFixed(4)),
      aboveCall: at.aboveCall,
      aboveFile: at.aboveFile,
      askedWith: [],
      ...(run.form === undefined || model.askedAs === undefined ? {} : { askedAs: model.askedAs }),
      report,
      measuredAt: run.ranAt,
    },
  });
  if (run.form === "flag") {
    const side = (answer: Answer): NonNullable<Raced["sides"]>["yes"] => {
      const { lines: at, ...counts } = sideOf(answered, answer, run);
      return { ...counts, line: at === null ? null : proposed(at, counts, answer), why: at === null ? whyNoSide(answer, counts, run.targets.call) : null };
    };
    const sides = { yes: side("yes"), no: side("no") };
    const noFile = sides.no.line?.file ?? null;
    return { ...base, line: null, why: sides.yes.line || sides.no.line ? "A Flag's lines are by side: yes and no." : "Neither side has lines yet.", sides, letPast: noFile === null ? null : missedYeses(answered, noFile).length };
  }
  const lines = linesFor({ olderPts: points, mayFile: run.mayFile, targets: run.targets });
  if (lines === null) return none(`No line reaches ${Math.round(run.targets.call * 100)} percent right with enough cases above it.`);
  return { ...base, line: proposed(lines, { cases: answered.length, right }), why: null };
}

/** Why a side of a Flag proposes no line, and about how many more cases would do it. */
function whyNoSide(answer: Answer, { cases, right, callWants }: { readonly cases: number; readonly right: number; readonly callWants: number | null }, target: number): string {
  const said = cases === 0 ? `It never answered ${answer}.` : `It answered ${answer} to ${cases} ${cases === 1 ? "case" : "cases"} and was right on ${right}.`;
  const goal = `${Math.round(target * 100)} percent`;
  return callWants === null ? `${said} That is not right often enough for a line at ${goal}, whatever the number of cases.` : `${said} A line needs about ${callWants} more ${callWants === 1 ? "case" : "cases"} it answers ${answer}, ${cases === 0 ? "nearly all of them" : "as often"} right.`;
}

const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
};

/**
 * The lines a run proposes for a model, to sign, whole: a Sort's or a Rate's one, or the sides of a Flag named. They are
 * worked out again from the run's own rows, so a line changed after the race is refused. What the rule says now is checked
 * when it is signed.
 */
export function linesToSign(run: RaceRun, model: string, sides: readonly Answer[] = []): { readonly lines: readonly UnsignedLine[] } | { readonly why: string } {
  const raced = run.models.find((m) => m.id === model);
  if (!raced) return { why: `${model} was not in that race.` };
  const flag = run.form === "flag";
  if (!flag && sides.length > 0) return { why: `${run.rule} has one pair of lines, and no sides.` };
  if (flag && sides.length === 0) return { why: `Say which side of ${run.rule} you sign: yes, no, or both.` };
  const named = flag ? ANSWERS.filter((s) => sides.includes(s)).map((s) => ({ side: s, line: raced.sides?.[s].line ?? null, why: raced.sides?.[s].why ?? raced.why })) : [{ side: null, line: raced.line, why: raced.why }];
  const none = named.find((n) => n.line === null);
  if (none) return { why: `That race proposes no lines for ${model}${none.side === null ? "" : ` on ${none.side}`}. ${none.why ?? ""}`.trim() };
  const lines = named.map((n) => n.line as UnsignedLine);
  const { models: _m, ...rest } = run;
  const again = readRows(rest, { id: raced.id, zeroDataRetention: raced.zeroDataRetention, askedAs: raced.askedAs, exemptionSignedBy: lines[0]?.exemptionSignedBy }, lines[0]?.evidence.report ?? "");
  const now = (l: UnsignedLine) => (l.answer === undefined ? again.line : (again.sides?.[l.answer].line ?? null));
  if (!lines.every((l) => same(now(l), l))) return { why: `The lines for ${model} changed since the race. Race it again.` };
  return { lines };
}

/** The one line a run proposes for a model, to sign, for a Sort or a Rate. A Flag's are by side: linesToSign. */
export function lineToSign(run: RaceRun, model: string): { readonly line: UnsignedLine } | { readonly why: string } {
  const got = linesToSign(run, model);
  return "why" in got ? got : { line: got.lines[0] as UnsignedLine };
}

/** Which real yeses a sure no would have let past, by each case's name, such as owner/repo#12. For the owner alone: a run's own numbers hold only how many. */
export function missedYesesOf(run: RaceRun, model: string): string[] {
  const raced = run.models.find((m) => m.id === model);
  return missedYeses(run.rows.filter((r) => r.model === model && r.error === null), raced?.sides?.no.line?.file ?? null);
}
