// The three types of rule, in the words a person reads. Nate's order of Dec 18, Phase H: "Type" is Sort, Flag or Rate, read from the
// rule's own file and never guessed. What a rule does, label, route or mark, is "Does". A Sort's file is written without its type, so the
// package already on npm still reads it: nothing here ever puts "sort" in one.
import { type Form, formOf as formIn, LEVELS, type Rule } from "@eve-lines/shapes";

export type { Form };
export const typeOf = (rule: { readonly form?: Form | undefined }): Form => formIn(rule);
export const TYPE_WORDS: Record<Form, string> = { sort: "Sort", flag: "Flag", rate: "Rate" };

/** The first thing New rule asks: each type, what it does, and one example. */
export const TYPES: readonly { form: Form; what: string; example: string; answers: string }[] = [
  { form: "sort", what: "Picks one of the options you name.", example: "Which label fits this issue?", answers: "bug, enhancement, or question" },
  { form: "flag", what: "Answers yes or no.", example: "Is this issue a bug report?", answers: "yes, or no" },
  { form: "rate", what: "Picks a level on a scale you name.", example: "How urgent is this issue?", answers: "can wait, soon, or now" },
];

/** What one option is called, for a type. */
export const OPTION_WORDS: Record<Form, { one: string; many: string }> = { sort: { one: "option", many: "options" }, flag: { one: "answer", many: "answers" }, rate: { one: "level", many: "levels" } };

const blank = () => ({ id: "", sentence: "" });
/** The options each type starts with: two to name, yes and no, or three levels. */
export const blankOptions = (form: Form): Rule["options"] => (form === "flag" ? [{ id: "yes", sentence: "" }, { id: "no", sentence: "" }] : Array.from({ length: form === "rate" ? LEVELS.fewest : 2 }, blank));

/**
 * A draft as another type. Its name and its question stay, and so does each option that still has a place. `was` is what it held the last
 * time it was that type, so going there and back loses nothing.
 */
export function asType(rule: Rule, form: Form, was?: Rule["options"]): Rule {
  const { form: _, ...rest } = rule;
  const named = rule.options.filter((o) => o.id || o.sentence);
  const options =
    was ??
    (form === "flag"
      ? blankOptions("flag").map((o) => rule.options.find((x) => x.id === o.id) ?? o)
      : [...named, ...Array.from({ length: Math.max(0, blankOptions(form).length - named.length) }, blank)]);
  const ids = options.map((o) => o.id);
  return { ...rest, ...(form === "sort" ? {} : { form }), options, wayOut: form === "sort" && rule.wayOut !== null && ids.includes(rule.wayOut) ? rule.wayOut : null, askOnly: rule.askOnly.filter((id) => ids.includes(id)) };
}

/** A pair of lines, or one side of a Flag's. */
export type SidedLine = { readonly call: number; readonly file: number | null; readonly answer?: "yes" | "no" | undefined };
const score = (n: number): string => String(Number(n.toFixed(3)));

/** Who reads it, and what kind of rule it is of. Only the owner answers the Brief, and takes back what it filed, so to anyone else it names the owner. */
type Told = { /** The owner reads it. */ readonly mine: boolean; /** The rule runs only when asked. */ readonly asked?: boolean | undefined };
/** Whom the Brief asks. */
const whom = (mine: boolean): string => (mine ? "you" : "the owner");
/**
 * What one pair of lines comes to, said plainly: a Sort's, a Rate's, or one side of a Flag's. In the Brief it asks the owner, suggests and
 * files. A rule that runs only when asked does none of that: it answers whoever asked, sure or likely, or says a person decides, and adds
 * nothing to an issue. So the same two lines read another way there: `asked`.
 */
export function lineInWords({ call, file, answer }: SidedLine, { mine, asked = false }: Told): string {
  const [at, sure] = [score(call), file === null ? null : score(file)];
  // A Flag answers a side only from one half up: under it, the other side answered. So a side whose line is at one half has no below to say.
  const below = answer && call <= 0.5 ? "" : `below ${at}, it ${asked ? "says a person decides" : `asks ${whom(mine)}`}. `;
  const start = answer ? `On ${answer}: ${below}${below ? "From" : "from"}` : `${below.replace(/^b/, "B")}From`;
  // Where the two lines sit at one score there is no likely between them, so it is said once.
  const one = sure === at;
  const files = answer === "no" ? "it takes the no by itself: nothing is added, and no card opens." : answer === "yes" ? `it files the yes by itself, and ${whom(mine)} can undo it.` : `it files by itself, and ${whom(mine)} can undo it.`;
  if (asked) {
    const it = answer ? `it answers ${answer}` : "it answers";
    if (one) return `${start} ${at} up, ${it}, as sure.`;
    return `${start} ${at} up, ${it}, as likely. ${sure === null ? `It is never sure${answer ? ` of a ${answer}` : ""}.` : `From ${sure} up, ${it}, as sure.`}`;
  }
  if (one) return `${start} ${at} up, ${files}`;
  const suggests = answer ? `it suggests ${answer}.` : `it suggests an answer${sure === null ? (mine ? ", and you decide" : ", and the owner decides") : ""}.`;
  const never = answer === "no" ? `It always asks ${whom(mine)} about a no.` : answer === "yes" ? "It never files a yes by itself." : "It never files by itself.";
  return `${start} ${at} up, ${suggests} ${sure === null ? never : `From ${sure} up, ${files}`}`;
}
/** The same, short, for a card or a row: "suggest at 0.62, file at 0.93", and by side for a Flag. */
export const linesShort = (lines: readonly SidedLine[]): string =>
  lines.map((l) => `${l.answer ? `${l.answer}: ` : ""}suggest at ${score(l.call)}${l.file === null ? "" : `, ${l.answer === "no" ? "take it" : "file"} at ${score(l.file)}`}`).join("; ");

/** What a Flag does about a side with no signed line. */
export const unsignedSide = (side: "yes" | "no", { mine, asked = false }: Told): string => (asked ? `when it would say ${side}, it says a person decides` : `it asks ${whom(mine)} about every ${side}`);
/** The one side a Flag is signed on, or null when both are signed, or none. */
export const onlySide = (lines: readonly SidedLine[] | undefined): "yes" | "no" | null => (lines?.length === 1 ? (lines[0]?.answer ?? null) : null);
/** What a Flag signed on one side does with the other, or null when both are signed, or none. */
export const oneSided = (lines: readonly SidedLine[] | undefined, told: Told): string | null => {
  const only = onlySide(lines);
  return only ? `Only its ${only} side is signed, so ${unsignedSide(only === "yes" ? "no" : "yes", told)}.` : null;
};

/**
 * What an application can work out of an issue from being left to a person: the owner may not know that it can. Planning's answers of
 * Dec 20, and the orchestrator's fourth case. A Flag answers a side only from one half up, so a side whose call line is there always
 * answers, and whatever was left leaned the other way. `lines` are the ones in use. Null where it can work out nothing: a Sort, a Rate, a
 * Flag with no line, both sides at one half or under, or both above it at one line.
 */
export function canWorkOut(lines: readonly SidedLine[] | undefined): string | null {
  const of = (side: "yes" | "no") => lines?.find((l) => l.answer === side)?.call ?? null;
  const [yes, no] = [of("yes"), of("no")];
  const says = (how: string, side: "yes" | "no") => `An application that is left to a person can ${how}tell that the rule leaned ${side}.`;
  if (yes === null && no === null) return null;
  if (yes === null || no === null) return says((yes ?? no ?? 1) <= 0.5 ? "" : "often ", yes === null ? "yes" : "no");
  if (yes <= 0.5 && no <= 0.5) return null;
  if (yes <= 0.5 || no <= 0.5) return says("", yes <= 0.5 ? "no" : "yes");
  return yes === no ? null : says("sometimes ", yes > no ? "yes" : "no");
}
