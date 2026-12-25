// A model call the Gateway refused, in words a stranger can act on, by Nate's order of Dec 17, part 2: "say it in words a stranger
// can act on, not "GatewayInternalServerError 403"". The words are the orchestrator's call, dec17-refused-words. The runs lane keeps
// the same two in agents/brief/agent/lib/refused.ts, by the same names; refused.test.ts reads that file and fails if either differs.
//
// The lane hands back only "<ErrorName> <status>", never the Gateway's own message, on purpose: a message can quote what was sent
// (packages/lane/src/ask.ts, errorLabel), and the orchestrator's amendment of dec17-refused-words keeps that guard: nothing a call
// sent may show. So a 403 is read as the one every Lines call can meet, since every call asks for zero data retention, and any
// other refusal names the lane's label: "The model call was refused (<ErrorName> <status>). Nothing was spent."

/** A 403 that asks for zero data retention. Word for word, dec17-refused-words. */
export const ZDR_REFUSED =
  "The model call was refused. Lines asks every model to keep nothing (zero data retention). On a Vercel Hobby team, that needs bought AI Gateway credit; free credit does not count. See Money: https://github.com/nkaustin83/lines-app#money";

/** Any other refusal, given the lane's label, "<ErrorName> <status>". Word for word, dec17-refused-words as amended. */
export const REFUSED = (status: number | string) => `The model call was refused (${status}). Nothing was spent.`;

/**
 * A model that did not answer: a timeout, or a 5xx, a Gateway that did not answer, not one that said no. Given the lane's label,
 * "<ErrorName> <status>", or the error's name alone for a timeout. Word for word, dec17-refused-words as the orchestrator added to it.
 */
export const UNANSWERED = (status: number | string) => `The model did not answer (${status}). Try again in a minute.`;

/**
 * The lane's label for a refused call: an error's name and a 4xx status, such as "GatewayInternalServerError 403". Only a 4xx is a
 * refusal, as the runs lane counts it too: a 5xx is a Gateway that did not answer, not one that said no.
 */
const LABEL = /\b([A-Z][A-Za-z]*Error) (4\d\d)\b/;
/** The lane's label for a call not answered: an error's name and a 5xx status, or a timeout's name alone. */
const NO_ANSWER = /\b(?:([A-Z][A-Za-z]*Error) (5\d\d)|((?=[A-Z])[A-Za-z]*(?:Timeout|Abort)[A-Za-z]*Error))\b(?! \d)/;

/**
 * Whether a call that failed cost nothing: the Gateway said no to it before any model was asked. One that timed out, or was tried again
 * after a try that may have been answered, is not known to. server/race.ts counts by the same, as REFUSED.
 */
export const costNothing = (label: string): boolean => /(?:^|\s)(?!\w*Retry)\w+Error 4(?!08)\d\d\b/.test(label);

/** One refused call's words, from the lane's label: the error's name and its status. Nothing the call sent. */
export const refusedWords = (name: string, status: number): string => (status === 403 ? ZDR_REFUSED : REFUSED(`${name} ${status}`));

/**
 * Words Lines shows that may carry the lane's label, as a race's "No call answered: GatewayInternalServerError 403.", with the label
 * said in words: a 4xx refused, a 5xx or a timeout not answered. Anything else, and null, is as it was.
 */
export function inWords<T extends string | null | undefined>(text: T): T | string {
  if (typeof text !== "string") return text;
  const refused = LABEL.exec(text);
  const silent = refused ? null : NO_ANSWER.exec(text);
  const m = refused ?? silent;
  if (!m) return text;
  const words = refused ? refusedWords(refused[1]!, Number(refused[2])) : UNANSWERED(silent![3] ?? `${silent![1]} ${silent![2]}`);
  const before = text
    .slice(0, m.index)
    .trim()
    .replace(/[:;,]$/, "");
  const after = text
    .slice(m.index + m[0].length)
    .replace(/^\s*\.\s*/, "")
    .trim();
  return [before ? `${before}.` : "", words, after].filter(Boolean).join(" ");
}
