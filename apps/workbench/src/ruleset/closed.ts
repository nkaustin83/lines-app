// Why a signed line is not in use, and what a rule with none does, in words, by planning's answer 5 of Dec 20. The lane closes a line as
// Lines starts, packages/lane/src/lines.ts, and keeps its reason to itself. That file reads node:crypto, so a page cannot take it: the same
// checks stand here, in its order, on the same shapes, and closed.test.ts holds the two to one answer. One reason more is the page's own:
// a line no yes of the owner's on record signs, which packages/rules leaves out of the build.
import { formOf, MIN_CASES, parseLines, type Rule, type SignedLine as LineInFile, WAYS } from "@eve-lines/shapes";

import type { May } from "./may.ts";

export type ClosedWhy =
  | "schema"
  | "made-up"
  | "another-rule"
  | "not-the-owners"
  | "duplicate"
  | "evidence-model-mismatch"
  | "question-changed"
  | "asked-differently"
  | "wrong-side"
  | "sides-differ"
  | "too-few-cases"
  | "too-few-cases-for-file-line"
  | "no-yes";
export type ClosedLine = { readonly why: ClosedWhy; readonly answer?: "yes" | "no" | undefined };
type Side = "yes" | "no" | undefined;

type Given = {
  rule: Rule;
  /** Its lines.json, as it is in the repo, or undefined when it has none. */
  text: string | undefined;
  /** The fingerprint of the rule's words now. */
  words: string;
  theOwner: (signer: string) => boolean;
  /** Whether a yes of the owner's on record signs this line. Left out where yeses are not what a line stands on. */
  onRecord?: ((line: LineInFile) => boolean) | undefined;
};

/** Every line in a rule's file that is not in use, and why, in the file's order. One whose file line alone is shut is here too. */
export function closedOf({ rule, text, words, theOwner, onRecord }: Given): ClosedLine[] {
  if (text === undefined) return [];
  let file: ReturnType<typeof parseLines>;
  try {
    file = parseLines(JSON.parse(text));
  } catch {
    return [{ why: "schema" }];
  }
  if (file.madeUp) return file.lines.length ? [{ why: "made-up" }] : [];
  const closed: ClosedLine[] = [];
  const open = new Map<Side, LineInFile>();
  const seen = new Set<Side>();
  const shut = (line: LineInFile, why: ClosedWhy) => void closed.push({ why, ...(line.answer ? { answer: line.answer } : {}) });
  for (const line of file.lines) {
    const { answer, evidence } = line;
    if (line.rule !== rule.id) shut(line, "another-rule");
    else if (seen.has(answer)) {
      open.delete(answer);
      shut(line, "duplicate");
    } else {
      seen.add(answer);
      if (!theOwner(line.signedBy)) shut(line, "not-the-owners");
      else if ((answer !== undefined) !== (rule.form === "flag")) shut(line, "wrong-side");
      else if (evidence.model !== line.model) shut(line, "evidence-model-mismatch");
      else if (evidence.questionFingerprint !== words) shut(line, "question-changed");
      // Every rule is asked alone: agents/brief's lane names none asked beside another.
      else if (evidence.askedWith.length || !WAYS[formOf(rule)].includes(evidence.askedAs ?? "choice")) shut(line, "asked-differently");
      else if (evidence.aboveCall.cases < MIN_CASES.call) shut(line, "too-few-cases");
      else if (onRecord && !onRecord(line)) shut(line, "no-yes");
      else {
        if (line.file !== null && (evidence.aboveFile?.cases ?? 0) < MIN_CASES.file) shut(line, "too-few-cases-for-file-line");
        open.set(answer, line);
      }
    }
  }
  const [yes, no] = [open.get("yes"), open.get("no")];
  if (yes && no && (yes.model !== no.model || (yes.evidence.askedAs ?? "choice") !== (no.evidence.askedAs ?? "choice") || yes.zeroDataRetention !== no.zeroDataRetention)) {
    shut(yes, "sides-differ");
    shut(no, "sides-differ");
  }
  return closed;
}

/** Whether this reason leaves nothing of the line in use. A file line shut for too few cases leaves its call line open. */
export const closes = (c: ClosedLine): boolean => c.why !== "too-few-cases-for-file-line";

const BECAUSE: Record<Exclude<ClosedWhy, "wrong-side" | "too-few-cases-for-file-line">, string> = {
  schema: "the file it is in cannot be read",
  "made-up": "it is a made-up example, which signs nothing",
  "another-rule": "it is written for another rule",
  "not-the-owners": "someone who is not this Lines' owner signed it",
  duplicate: "two are written for the same thing, and Lines cannot tell which one holds",
  "evidence-model-mismatch": "it was measured on another model than the one it is for",
  "question-changed": "the rule's words changed after it was measured",
  "asked-differently": "it was measured with the rule asked in another way than Lines asks it now",
  "sides-differ": "its yes side and its no side were not measured the same way, on one model, and one call answers both",
  "too-few-cases": `fewer than ${MIN_CASES.call} cases stand above it`,
  "no-yes": "no yes of the owner's on record signs it as it is written",
};

/**
 * Where the owner did sign the line, and it is not in use all the same. They may think that a yes was lost, so the words say it was not,
 * and what opens a line again: the orchestrator's word, Dec 20.
 */
const THEIRS: readonly ClosedWhy[] = ["evidence-model-mismatch", "question-changed", "asked-differently", "wrong-side", "sides-differ", "too-few-cases"];
export const saysHow = (closed: readonly ClosedLine[]): boolean => closed.some((c) => THEIRS.includes(c.why));
/** Who does what opens a line: the owner does both, an admin may race and not sign, and anyone else may do neither. */
const raceAndSign = (it: string, may: May): string => (may("sign") ? `race ${it} and sign` : may("run") ? `race ${it}, and the owner signs` : `the owner races ${it} and signs`);
const kept = (may: May): string => ` The signature is kept on record. To put a line to work again, ${raceAndSign("the rule", may)} the lines the race finds.`;

/** Each line that is not in use, and why, in a sentence or two, to whoever `may` is asked of. Said once where a Flag's two sides have one reason. */
export function closedWords(closed: readonly ClosedLine[], may: May): string[] {
  const reasons = [...new Set(closed.map((c) => c.why))];
  return reasons.map((why) => {
    const sides = [...new Set(closed.filter((c) => c.why === why).flatMap((c) => (c.answer ? [c.answer] : [])))];
    const which = sides.length === 1 ? `The signed line on its ${sides[0]} side` : sides.length ? "The signed line on each side" : "Its signed line";
    if (why === "too-few-cases-for-file-line") {
      const its = which.replace("signed line", "file line").replace("Its signed", "Its file");
      return `${its} is not in use: fewer than ${MIN_CASES.file} cases stand above it. Its call line is.`;
    }
    const because = why === "wrong-side" ? (sides.length ? "it is for one side, and only a Flag has sides" : "it does not say which side of the Flag it is for") : BECAUSE[why];
    return `${which} is not in use: ${because}.${THEIRS.includes(why) ? kept(may) : ""}`;
  });
}

/** What a rule that is on does while no signed line is open, and what opens one, unless that is said already. */
export const noOpenLine = ({ id, asked, floor, closed, may }: { id: string; /** It runs only when asked. */ asked: boolean; floor: Rule["floor"]; /** Its lines that are not in use. */ closed: readonly ClosedLine[]; /** Who it is said to. */ may: May }): string =>
  `${id} has no signed line${closed.length ? " in use" : ""}, so ${asked ? "" : floor === "ask" ? "the Brief asks about every case, and " : "the Brief adds nothing to an issue, and "}an application cannot ask it.${saysHow(closed) ? "" : ` To give it one, ${raceAndSign("it", may)} the lines the race finds.`}`;
