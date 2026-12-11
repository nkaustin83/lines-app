// labels.json, beside a rule's rule.json, and rules/lists.json, the lists its labels are picked from. Frozen Dec 9,
// 2026, by Nate's picks on the workbench's sheet: on wb-rule-belongs, "One project and one workflow for each rule,
// picked from lists you keep, plus free tags.", and on wb-rule-type, "What the rule does in the app, like label, route,
// or flag." Checked word for word against his saved answers, by script.
//
// Labels are not a rule's words: the fingerprint of its words never reads them, so changing them never makes a rule a
// draft, and rule.json's frozen shape stays as it is. Whatever reads rules reads rules/<id>/rule.json only, so neither
// file is taken for a rule. A frozen shape changes only by the engine lane, in one commit, with one line in that
// commit that says what changed and which lane follows.
import { z } from "zod";

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "lowercase words joined by dashes");
const slugs = (what: string) =>
  z.array(slug).refine((xs) => new Set(xs).size === xs.length, { message: `A ${what} is named twice.` });

/** One rule's labels: one project, one workflow, and one type, each from Nate's lists, and free tags. */
export const LabelsSchema = z
  .object({
    kind: z.literal("lines-rule-labels"),
    version: z.literal(1),
    /** The project the rule belongs to, from the lists. Its lines are measured on this project's cases. */
    project: slug,
    /** The workflow within the project, from the lists. Required: one project and one workflow for each rule. */
    workflow: slug,
    /** What the rule does in the app, from the lists: label, route, flag, and what Nate adds. */
    type: slug,
    /** Free tags, for what cuts across projects, like github or triage. */
    tags: slugs("tag"),
    /** Present, and true, only on a made-up example. */
    madeUp: z.literal(true).optional(),
  })
  .strict();

/** Nate's lists: the projects, workflows, and rule types a rule's labels are picked from. */
export const ListsSchema = z
  .object({
    kind: z.literal("lines-lists"),
    version: z.literal(1),
    about: z.string(),
    projects: slugs("project"),
    workflows: slugs("workflow"),
    types: slugs("type"),
  })
  .strict();

export type Labels = z.infer<typeof LabelsSchema>;
export type Lists = z.infer<typeof ListsSchema>;

/** Parses a labels.json. Throws, naming what is wrong. */
export function parseLabels(input: unknown): Labels {
  return LabelsSchema.parse(input);
}

/** Parses rules/lists.json. Throws, naming what is wrong. */
export function parseLists(input: unknown): Lists {
  return ListsSchema.parse(input);
}

/** Why a rule's labels are not on the lists, in plain words, or an empty list. */
export function offTheLists(labels: Labels, lists: Lists): string[] {
  const out: string[] = [];
  if (!lists.projects.includes(labels.project)) out.push(`its project, ${labels.project}, is not on the lists`);
  if (!lists.workflows.includes(labels.workflow)) out.push(`its workflow, ${labels.workflow}, is not on the lists`);
  if (!lists.types.includes(labels.type)) out.push(`its type, ${labels.type}, is not on the lists`);
  return out;
}

export function labelsJsonSchema(): unknown {
  return z.toJSONSchema(LabelsSchema);
}

export function listsJsonSchema(): unknown {
  return z.toJSONSchema(ListsSchema);
}

