// Made-up rulesets for the tests.
import { createHash } from "node:crypto";

import { askedOf, questionCanonical, wordsFingerprint, type Rule } from "@eve-lines/shapes";

import { GENERATED, type Files, type UnsignedLine } from "../src/index.ts";

export const OWNER = "made-up-owner";
export const AT = "2026-12-10T12:00:00-08:00";
export const given = (at = AT, more: object = {}) => ({ by: OWNER, at, ...more });

export const ruleOf = (id: string, more: Partial<Rule> = {}) => ({
  kind: "lines-rule",
  version: 1,
  id,
  question: `Made up: what is ${id}?`,
  options: [
    { id: "big", sentence: "It is big." },
    { id: "small", sentence: "It is small." },
  ],
  wayOut: null,
  floor: "ask",
  undo: true,
  outsideEffect: false,
  askOnly: [],
  draftedBy: "made-up-person",
  acceptedBy: null,
  acceptedAt: null,
  ...more,
});
export const labelsOf = (more: object = {}) => ({ kind: "lines-rule-labels", version: 1, project: "shop", workflow: "new-issues", type: "label", tags: [], ...more });
export const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

const wordsOf = (rule: object) => `sha256:${createHash("sha256").update(questionCanonical(askedOf(rule as Rule))).digest("hex")}`;

/** A ruleset of one owner, whose Brief runs shop and new-issues. Each rule marked accepted has its yes on record. */
export function files(rules: Record<string, object> = {}, more: Record<string, string> = {}): Files {
  return {
    "config/owner.json": json({ github: OWNER }),
    "rules/lists.json": json({ kind: "lines-lists", version: 1, about: "Made up.", projects: ["shop"], workflows: ["new-issues"], types: ["label", "route", "flag"] }),
    "rules/brief.json": json({ kind: "lines-brief", version: 1, project: "shop", workflow: "new-issues" }),
    [GENERATED]: "stale",
    ...(Object.values(rules).some((r) => (r as Rule).acceptedBy !== null) ? { "rules/yeses.json": json({ kind: "lines-yeses", version: 1, yeses: Object.values(rules).filter((r) => (r as Rule).acceptedBy !== null).map((r) => ({ kind: "accept", rule: (r as Rule).id, by: (r as Rule).acceptedBy, at: (r as Rule).acceptedAt, words: wordsOf(r) })) }) } : {}),
    ...Object.fromEntries(Object.entries(rules).flatMap(([id, rule]) => [[`rules/${id}/rule.json`, json(rule)], [`rules/${id}/labels.json`, json(labelsOf())]])),
    ...more,
  };
}

export async function lineOf(rule: object, more: Partial<UnsignedLine> = {}, evidence: object = {}): Promise<UnsignedLine> {
  const r = rule as unknown as Rule;
  return {
    rule: r.id,
    model: "made-up/model-1",
    call: 0.8,
    file: 0.95,
    zeroDataRetention: true,
    evidence: {
      model: "made-up/model-1",
      questionFingerprint: await wordsFingerprint(r),
      cases: 200,
      rightRate: 0.9,
      aboveCall: { cases: 180, right: 170 },
      aboveFile: { cases: 120, right: 118 },
      askedWith: [],
      report: "Made up.",
      measuredAt: "2026-12-10T19:00:00.000Z",
      ...evidence,
    },
    ...more,
  };
}

export const accepted = (id: string, more: Partial<Rule> = {}) => ruleOf(id, { acceptedBy: OWNER, acceptedAt: "2026-12-10T10:00:00-08:00", ...more });
