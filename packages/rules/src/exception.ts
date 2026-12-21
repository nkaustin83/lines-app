// The owner's exception to zero retention, for one rule and one model that keeps what it is sent. Nate's rule: such a model
// runs only by an exception the owner makes, kept with the rule's lines, and only on cases marked public or made up. Before
// this, the only place an exception could live was a signed line, and a line needs a race first, so the first exception
// could never be made. This is its own record, rules/<id>/exceptions.json, made by the owner's typed press. The
// orchestrator's call dec17-f1-exception, Dec 17, under Nate's words to Ops that day: "We can make an exception to ZDR for
// testing to use the free credits."
//
// It runs no model and signs no line. A race reads it, through exceptionsOf, and still refuses the model on private
// cases. A line the owner signs later, for that model, carries it as exemptionSignedBy.
import { EXCEPTIONS_ABOUT, parseExceptions, parseLines, type Exceptions } from "@eve-lines/shapes";

import { asText, isId, readAs, ruleFile, textOf, type Files } from "./files.ts";
import { isOwner, ownersFormOf, readRuleset, type Ruleset } from "./ruleset.ts";
import { NOT_PROVED, provedEnough, type Result } from "./yes.ts";

export interface ExceptionAsk {
  readonly rule: string;
  /** The model, by its gateway id. */
  readonly model: string;
  /** The gateway's own word that it keeps what it is sent: its zdr is "none". */
  readonly keeps: boolean;
}

export interface ExceptionGiven {
  /** Who makes it. It counts only when they are the owner. */
  readonly by: string;
  /** When, with its offset. */
  readonly at: string;
  /** The rule's name, as the owner typed it. */
  readonly typed: string;
  /** "hosted" from the web, and then `proved`, as a yes: yes.ts's Given. */
  readonly via?: "hosted" | undefined;
  readonly proved?: boolean | undefined;
}

const no = (why: string): Result => ({ ok: false, why });
const FILE = "exceptions.json";

/** What the owner's exception changes, or why it may not be made. */
export async function giveException(files: Files, ask: ExceptionAsk, given: ExceptionGiven): Promise<Result> {
  try {
    const set = await readRuleset(files);
    if (set.owner === null) return no("No one owns this copy yet, so no exception counts. Run lines init, and say who does.");
    if (!provedEnough(given)) return no(NOT_PROVED);
    const by = ownersFormOf(given.by, set.ownerSigners);
    if (by === null) return no(`Only ${set.owner} makes an exception here, and this one is ${given.by}'s.`);
    if (Number.isNaN(Date.parse(given.at))) return no("The exception has no time.");
    const id = ask.rule;
    if (!isId(id)) return no(`${id} is not a rule's name.`);
    const state = set.rules.find((r) => r.id === id);
    if (!state) return no(`There is no rule ${id} here that can be read.`);
    if (state.rule.madeUp) return no(`${id} is a made-up example. A made-up rule is never raced.`);
    if (given.typed.trim().toLowerCase() !== id) return no(`To make an exception, type the rule's name, ${id}.`);
    if (!ask.keeps) return no(`${ask.model} keeps nothing it is sent, so it needs no exception.`);
    const path = ruleFile(id, FILE);
    const kept: Exceptions = readAs(files, path, parseExceptions) ?? { kind: "lines-exceptions", version: 1, rule: id, about: EXCEPTIONS_ABOUT, exceptions: [] };
    if (kept.rule !== id) return no(`${path} is ${kept.rule}'s, not ${id}'s.`);
    const before = kept.exceptions.find((e) => e.model === ask.model && isOwner(e.by, set.ownerSigners));
    if (before) return no(`${id} has an exception for ${ask.model} already, made by ${before.by} at ${before.at}.`);
    const next = parseExceptions({ ...kept, exceptions: [...kept.exceptions, { model: ask.model, by, at: given.at }] });
    return { ok: true, files: { [path]: asText(next) }, message: `rules/${id}: an exception for ${ask.model}, which keeps what it is sent, by ${by} at ${given.at}` };
  } catch (error) {
    return no(error instanceof Error ? error.message : "The rules could not be read.");
  }
}

/**
 * The models the owner made an exception for, for this rule, and who made it: from its own record, and from a line the
 * owner signed with one. Only the owner's, in any form config/owner.json knows them by. A made-up lines file carries none.
 */
export function exceptionsOf(set: Ruleset, files: Files, id: string): Record<string, string> {
  const out: Record<string, string> = {};
  const linesText = textOf(files, ruleFile(id, "lines.json"));
  if (linesText !== undefined) {
    try {
      const { lines, madeUp } = parseLines(JSON.parse(linesText));
      if (!madeUp) for (const l of lines) if (l.rule === id && l.exemptionSignedBy !== undefined && isOwner(l.exemptionSignedBy, set.ownerSigners)) out[l.model] = l.exemptionSignedBy;
    } catch {
      // A lines file that does not fit carries no exception.
    }
  }
  try {
    const kept = readAs(files, ruleFile(id, FILE), parseExceptions);
    if (kept && kept.rule === id) for (const e of kept.exceptions) if (isOwner(e.by, set.ownerSigners)) out[e.model] ??= e.by;
  } catch {
    // A record that does not fit carries no exception.
  }
  return out;
}
