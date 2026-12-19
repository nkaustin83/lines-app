// The one place a rule becomes a job. Everything a person or a tool reads says rule: rule.json, cards, the CLI.
// Inside the code it is a Job. This is the edge between the two words.
import { parseRule } from "@eve-lines/shapes";

import type { Job } from "./types.ts";

/** The job a rule's words make, accepted or not. Only this file and measure.ts call it. */
export function jobOfRule(rule: ReturnType<typeof parseRule>): Job {
  return {
    id: rule.id,
    instructions: rule.question,
    options: Object.fromEntries(rule.options.map((option) => [option.id, option.sentence])),
    list: rule.options,
    ...(rule.form === undefined ? {} : { form: rule.form }),
    undo: rule.undo,
    outsideEffect: rule.outsideEffect,
    floor: rule.floor,
    askOnly: rule.askOnly,
  };
}

/**
 * Reads a rule.json and returns the job the lane runs. Throws, naming the rule, when the file breaks the
 * frozen shape, when it is a draft no person has accepted, or when it is a made-up example. Nothing
 * generated runs, and nothing made up runs.
 */
export function jobFromRule(input: unknown): Job {
  const rule = parseRule(input);
  if (rule.madeUp) throw new Error(`The rule ${rule.id} is made up. A made-up rule never runs.`);
  if (rule.acceptedBy === null) throw new Error(`The rule ${rule.id} is a draft. It runs only once a person accepts it.`);
  return jobOfRule(rule);
}
