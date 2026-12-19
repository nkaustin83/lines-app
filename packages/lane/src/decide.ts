import type { Experimental_DecisionModel as DecisionModel, Experimental_DecisionState as DecisionState } from "ai";

import { optionList, WAYS } from "@eve-lines/shapes";

import { askModel, NO_READING } from "./ask.ts";
import { band, isFlagLines } from "./band.ts";
import type { Store } from "./store.ts";
import { newDecisionId, newTicketId } from "./tickets.ts";
import type { AskedAs, BandResult, FlagLines, Job, Line, Reading, Ticket } from "./types.ts";

export interface DecideArgs {
  readonly job: Job;
  /** What the action touches, such as `owner/repo#12`. */
  readonly subject: string;
  readonly state: DecisionState;
  /**
   * A pinned gateway id, or a decision model instance such as a test mock. Null when the model is off: decide calls
   * nothing and returns the floor. Law 3: every rule has a floor with the model off.
   */
  readonly model: DecisionModel | null;
  /** The job's open line, a Flag's lines by side, or null for the floor: linesOf gives it. */
  readonly line: Line | FlagLines | null;
  readonly store: Pick<Store, "put" | "logCall">;
  /**
   * Overrides the line's setting. Zero retention is on unless the open line
   * carries Nate's signed exemption, or a calibration run turns it off for a model he green lit.
   */
  readonly zeroDataRetention?: boolean;
  readonly abortSignal?: AbortSignal;
}

export interface Decision {
  readonly decisionId: string;
  readonly reading: Reading;
  readonly result: BandResult;
  /**
   * A ticket for every option, so a person may pick any of them: past the floor, the top pick first, then the short
   * list, then the rest in the job's order. On an "ask" floor, every option in the job's order. On a "skip" floor, none.
   */
  readonly tickets: readonly Ticket[];
}

/**
 * How to ask a rule: the way its line was measured. A line from before Phase H says nothing, and was asked as a choice.
 * A line that names a way the rule cannot be asked never opened, so a wrong one here is asked the rule's own way.
 */
function wayOf(job: Job, line: Line | FlagLines): AskedAs {
  const said = (isFlagLines(line) ? line.askedAs : line.evidence.askedAs) ?? "choice";
  const ways = WAYS[job.form ?? "sort"];
  return ways.includes(said) ? said : (ways[0] as AskedAs);
}

/**
 * Ask one question and return tickets. The model never writes and
 * never acts. Any failure returns the job's floor.
 *
 * With the model off, or no line open, it calls nothing: the answer could only be thrown away, since a rule with no
 * open line returns its floor. Planning's word, Dec 10, on the runs lane's ask: "decide takes a null model, calls
 * nothing, and returns the floor. It also saves the call that is thrown away when no line is open."
 */
export async function decide(args: DecideArgs): Promise<Decision> {
  const { job, subject, state, model, line, store, abortSignal } = args;
  if (model === null || line === null) {
    const result: BandResult = { band: "unsure", floor: true, reason: model === null ? "model-off" : "line-closed" };
    return { ...(await ticketsFor(job, subject, NO_READING, result, store)), reading: NO_READING, result };
  }
  const zeroDataRetention = args.zeroDataRetention ?? line?.zeroDataRetention ?? true;
  const requestedModel = typeof model === "string" ? model : model.modelId;
  const { reading, error, ...cost } = await askModel({ job, askedAs: wayOf(job, line), state, model, zeroDataRetention, abortSignal });
  await store.logCall({
    at: new Date().toISOString(),
    rule: job.id,
    requestedModel,
    answeredModel: reading.modelId,
    inputTokens: cost.inputTokens,
    outputTokens: cost.outputTokens,
    costUsd: cost.costUsd,
    ms: cost.ms,
    zeroDataRetention,
    outcome: error !== null ? "error" : reading.pick === null || reading.probability === null ? "missing" : "answered",
    ...(error !== null ? { error } : {}),
  });

  const result = band(reading, job, line);
  return { ...(await ticketsFor(job, subject, reading, result, store)), reading, result };
}

/** The decision's tickets, stored: one for every option, in the order the card shows them. */
async function ticketsFor(job: Job, subject: string, reading: Reading, result: BandResult, store: Pick<Store, "put">): Promise<{ decisionId: string; tickets: Ticket[] }> {
  const decisionId = newDecisionId();
  const createdAt = new Date().toISOString();
  const all = optionList(job).map((o) => o.id);
  const order = !result.floor ? [...new Set([...shortList(reading, job), ...all])] : job.floor === "ask" ? all : [];

  const tickets = order.map(
    (pick, rank): Ticket => ({
      id: newTicketId(),
      decisionId,
      rule: job.id,
      ...(job.form === "flag" || job.form === "rate" ? { form: job.form } : {}),
      subject,
      pick,
      rank,
      probability: result.floor ? null : (probabilityOf(reading, pick) ?? null),
      confidence: result.floor ? null : reading.confidence,
      band: result.band,
      floor: result.floor,
      undo: job.undo,
      outsideEffect: job.outsideEffect,
      modelId: reading.modelId,
      createdAt,
      state: "open",
    }),
  );
  await store.put(...tickets);
  return { decisionId, tickets };
}

/** The top pick, then the next two by probability. */
function shortList(reading: Reading, job: Job): string[] {
  const known = new Set(Object.keys(job.options));
  const ranked = reading.ranked.filter((option) => known.has(option));
  const top = reading.pick !== null && known.has(reading.pick) ? [reading.pick] : [];
  return [...new Set([...top, ...ranked])].slice(0, 3);
}

/** The ticket's own probability: what the model gave this option. The top pick's and the short list's alike. */
function probabilityOf(reading: Reading, pick: string): number | undefined {
  if (pick === reading.pick) return reading.probability ?? undefined;
  return reading.probabilities[pick];
}
