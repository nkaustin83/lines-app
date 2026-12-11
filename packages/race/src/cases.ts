// A case: something the rule was asked about, and the option a person said is right. Cases hold people's words, so they
// stay on the machine, in cases/, which git never holds, and nothing a race writes ever holds a word of one.
import type { LabeledCase } from "@eve-lines/lane";
import type { CaseLabels, Rule } from "@eve-lines/shapes";
import { z } from "zod";

export interface Case {
  /** What it is called, such as owner/repo#12. Never its words. */
  readonly id: string;
  /** What the model reads, as the Brief sends it. */
  readonly state: { readonly title: string; readonly body: string };
  /** The option a person said is right. */
  readonly truth: string;
}

/** A cases file, such as cases/mine.json. One file may hold cases for many rules. */
export const CaseFileSchema = z
  .object({
    kind: z.literal("lines-cases"),
    /** Public and made-up cases may go to more models than private ones. When in doubt, private. */
    from: z.enum(["public", "private", "made-up"]),
    about: z.string().optional(),
    cases: z
      .array(
        z
          .object({
            id: z.string().min(1),
            title: z.string(),
            body: z.string().default(""),
            /** Each rule's right option, by the rule's id. */
            picks: z.record(z.string(), z.string()).optional(),
            /** The labels it carries. One that names an option says which is right, where picks does not. */
            labels: z.array(z.string()).optional(),
          })
          .strict(),
      )
      .refine((cs) => new Set(cs.map((c) => c.id)).size === cs.length, { message: "A case is in the file twice." }),
  })
  .strict();

export type CaseFile = z.infer<typeof CaseFileSchema>;

/** Reads a cases file. Throws in plain words, and never with a word of a case. */
export function caseFileOf(text: string): CaseFile {
  let value: unknown;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("The cases file is not JSON.");
  }
  const found = CaseFileSchema.safeParse(value);
  if (!found.success) {
    const first = found.error.issues[0];
    throw new Error(`The cases file does not fit its shape, at ${first?.path.join(".") || "its top"}. packages/race/README.md shows one.`);
  }
  return found.data;
}

/** The option a set of labels says is right, or null. A case carries exactly one label that names an option. */
export function caseLabelOf(options: readonly string[], labels: readonly string[], fold: Readonly<Record<string, string>> = {}): string | null {
  const hits = labels.flatMap((l) => (options.includes(l) ? [l] : Object.hasOwn(fold, l) ? [fold[l] as string] : []));
  return hits.length === 1 && options.includes(hits[0] as string) ? (hits[0] as string) : null;
}

/** A rule's cases from a file. A case that does not say which of the rule's options is right is left out. */
export function casesFor(file: CaseFile, rule: Pick<Rule, "id" | "options">, labels: CaseLabels | null = null): Case[] {
  const options = rule.options.map((o) => o.id);
  return file.cases.flatMap((c) => {
    const said = c.picks && Object.hasOwn(c.picks, rule.id) ? (c.picks[rule.id] as string) : null;
    const truth = said ?? caseLabelOf(options, c.labels ?? [], labels?.fold);
    return truth !== null && options.includes(truth) ? [{ id: c.id, state: { title: c.title, body: c.body }, truth }] : [];
  });
}

/**
 * The cases the owner's taps labeled, as a cases file. The store keeps each one's id and option and never its words, so
 * `issueOf` reads the words from where they live. A tap that says only what is wrong says nothing of what is right, so
 * it is no case. A later tap on the same issue and rule takes an earlier one's place.
 */
export async function fromTaps(taps: readonly LabeledCase[], issueOf: (subject: string) => Promise<{ readonly title: string; readonly body: string } | null>): Promise<CaseFile> {
  const bySubject = new Map<string, Record<string, string>>();
  for (const tap of [...taps].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    const picks = { ...bySubject.get(tap.subject) };
    if (tap.label !== null) picks[tap.rule] = tap.label;
    // They said that was wrong, as an Undo does: what they had said is no case now.
    else if (picks[tap.rule] === tap.not) delete picks[tap.rule];
    if (Object.keys(picks).length) bySubject.set(tap.subject, picks);
    else bySubject.delete(tap.subject);
  }
  const cases: CaseFile["cases"] = [];
  for (const [id, picks] of bySubject) {
    const issue = await issueOf(id);
    if (issue !== null) cases.push({ id, title: issue.title, body: issue.body, picks });
  }
  return { kind: "lines-cases", from: "private", about: "From the owner's own taps on the Brief.", cases };
}
