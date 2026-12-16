// Three small files an admin's copy of Lines keeps, so nothing of one person's setup sits in code. Frozen Dec 10, 2026,
// with rules/yeses.json. A frozen shape changes only by the engine lane, in one commit, with one line in that commit
// that says what changed and which lane follows.
import { z } from "zod";

import { GITHUB_HANDLE, LINES_ACCOUNT } from "./signer.ts";

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "lowercase words joined by dashes");
const githubHandle = z.string().regex(GITHUB_HANDLE, "a GitHub handle");
const linesAccount = z.string().regex(LINES_ACCOUNT, 'a Lines account written "lines:<id> <name>"');

/**
 * config/owner.json: the one person whose yes counts. Null until `lines init` says who. With no owner, no yes counts.
 * `github` is their GitHub handle, or null. `lines`, when there, is their Lines account: a yes in either form is theirs.
 * Added Dec 16 by the order's C7; every owner.json before it still reads.
 */
export const OwnerSchema = z.object({ about: z.string().optional(), github: githubHandle.nullable(), lines: linesAccount.optional() }).strict();

/** rules/brief.json: the project and workflow whose rules the Brief runs. A rule labeled for another never runs there. */
export const BriefOfSchema = z.object({ kind: z.literal("lines-brief"), version: z.literal(1), project: slug, workflow: slug }).strict();

/**
 * rules/<id>/cases.json: how a repo's labels become cases for this rule. A label that names an option is a case for it
 * with no entry here. `fold` sends other labels to an option, like many small areas to one way out. Each of the rule's
 * cases carries exactly one such label. A rule with no such file folds nothing.
 */
export const CaseLabelsSchema = z
  .object({ kind: z.literal("lines-case-labels"), version: z.literal(1), fold: z.record(z.string().min(1), slug) })
  .strict();

export type Owner = z.infer<typeof OwnerSchema>;
export type BriefOf = z.infer<typeof BriefOfSchema>;
export type CaseLabels = z.infer<typeof CaseLabelsSchema>;

export const parseOwner = (input: unknown): Owner => OwnerSchema.parse(input);
export const parseBriefOf = (input: unknown): BriefOf => BriefOfSchema.parse(input);
export const parseCaseLabels = (input: unknown): CaseLabels => CaseLabelsSchema.parse(input);

export const ownerJsonSchema = (): unknown => z.toJSONSchema(OwnerSchema);
export const briefOfJsonSchema = (): unknown => z.toJSONSchema(BriefOfSchema);
export const caseLabelsJsonSchema = (): unknown => z.toJSONSchema(CaseLabelsSchema);
