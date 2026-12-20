// The eve side of the lane. eve is one adapter around it.
import { labelFor, linesOf, loadLines, type FlagLines, type Job, type Line, type LoadedLines, type Ticket } from "@eve-lines/lane";
import type { Experimental_DecisionModel as DecisionModel } from "ai";

import { settingOf } from "../../../../apps/workbench/server/setting-of.ts";
import { asActed } from "./act";
import { briefLines, rulesOwners } from "./brief-rules.generated.ts";
import { allJobs, jobs, ruleDoes } from "./jobs";
import { MOCK_MODEL_ID, mockDecisionModel, spikeLine } from "./spike";

export { allJobs, jobs } from "./jobs";

/**
 * The owner's signed lines, checked against the jobs as they are now. A line anyone else signed stays shut, and with no
 * owner, every one does. The owner in every form config/owner.json gives, a GitHub handle, a Lines account, or both, so a
 * line they signed by either opens: planning's call, Dec 17, break 7. The Brief asks each rule alone, one call per rule, so only a line measured that way opens:
 * loadLines closes any other as asked-differently. A Flag has a line for each side the owner signed.
 */
const loaded = loadLines(briefLines, allJobs, { signedBy: rulesOwners });

/** The model a rule is asked of, and the signed line its answer is held to: a Flag's by side. */
export interface Asking {
  /** Null when the model is off: the lane calls nothing, and the rule returns its floor. */
  readonly model: DecisionModel | null;
  /** Null when no line is signed. The lane calls nothing then either. */
  readonly line: Line | FlagLines | null;
}

/**
 * How a rule is asked: of the model its own signed line names, with that line as the Brief acts on it. `shut` is the
 * rules whose file line the undo guard has shut. `LINES_DECISION_MODEL` is for tests alone: `mock` asks a scripted
 * model with no network, and `off` asks none. A spike's lines are made up, as its rules are.
 */
export async function askingFor(job: Job, shut: ReadonlySet<string>, lines: Pick<LoadedLines, "open" | "flags"> = loaded): Promise<Asking> {
  const choice = settingOf(process.env, "LINES_DECISION_MODEL");
  if (choice === "off") return { model: null, line: null };
  if (choice === "mock") return { model: await mockDecisionModel(), line: asActed(spikeLine(job, MOCK_MODEL_ID), shut) };
  const line = process.env.LINES_SPIKE === "1" ? spikeLine(job, "made-up/model-1") : linesOf(lines, job.id);
  return line === null ? { model: "unsigned", line: null } : { model: line.model, line: asActed(line, shut) };
}

/** The owner's signed line for a rule, or a Flag's by side, as signed, whether the model is on or off. A card says what it files at. */
export function signedLineOf(job: Job): Line | FlagLines | null {
  if (process.env.LINES_SPIKE === "1" || process.env.LINES_DECISION_MODEL === "mock") return spikeLine(job, "made-up/model-1");
  return linesOf(loaded, job.id);
}

/** The Brief's rules with a signed line that put a label on an issue. */
export function signedRules(): readonly Job[] {
  const spike = process.env.LINES_SPIKE === "1" || process.env.LINES_DECISION_MODEL === "mock";
  return jobs.filter((job) => addsLabel(job.id) && (spike || linesOf(loaded, job.id) !== null));
}

/** True for a rule whose pick goes on an issue as a label. One that marks or routes never does. */
export function addsLabel(rule: string): boolean {
  return Object.hasOwn(ruleDoes, rule) && ruleDoes[rule] === "label";
}

/**
 * The label a ticket puts on its issue, or null when it puts on none: a Flag's yes puts on one named after the rule, and its
 * no, or a rule that does not label, puts on nothing.
 */
export function labelOf(ticket: Pick<Ticket, "rule" | "form" | "pick">): string | null {
  return addsLabel(ticket.rule) ? labelFor(ticket) : null;
}
