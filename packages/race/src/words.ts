// What a race says of itself, in words: the command's report, its progress, and the race replayed in the terminal all say it here.
import type { Raced, RaceRun } from "./shape.ts";

type Row = RaceRun["rows"][number];

export const cents = (usd: number): string => `${(usd * 100).toFixed(2)} cents`;

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
/** The call at the middle of these, from the quickest to the slowest, or null when there is none. */
export function middleCall(rows: readonly Pick<Row, "ms">[]): string | null {
  const ms = rows.map((r) => r.ms).sort((a, b) => a - b);
  return ms.length === 0 ? null : seconds(ms[Math.floor(ms.length / 2)] ?? 0);
}

/** How long one model's calls took, from the race's own rows: the call at the middle, and all of them added up. */
export function timeOf(run: Pick<RaceRun, "rows">, model: string): string {
  const rows = run.rows.filter((r) => r.model === model);
  const middle = middleCall(rows);
  return middle === null ? "No call was timed." : `A call took ${middle} at the middle, and ${seconds(rows.reduce((a, r) => a + r.ms, 0))} in all.`;
}

type Side = NonNullable<Raced["sides"]>["yes"];
/** The lines one side of a Flag would propose, or why it has none. A sure no files nothing: it goes on without asking. */
const sideWords = (s: Side, answer: "yes" | "no"): string =>
  s.line === null
    ? `No lines: ${s.why}`
    : `It would suggest at ${s.line.call}${s.line.file !== null ? `, and ${answer === "yes" ? "file" : "do nothing, without asking,"} at ${s.line.file}` : s.fileWants ? `. A file line needs about ${s.fileWants} more it answers ${answer}` : ""}.`;

/** Whether a model's race proposes a line, and where: one sentence, or two for a Flag, whose lines are by side. */
export function proposes(m: Raced): string[] {
  if (m.sides) return (["yes", "no"] as const).map((answer) => `On ${answer}, ${sideWords(m.sides![answer], answer).replace(/^./, (c) => c.toLowerCase())}`);
  return [m.line === null ? `No lines: ${m.why}` : `It would suggest at ${m.line.call}${m.line.file === null ? ", and file nothing" : `, and file at ${m.line.file}`}.`];
}

/** A finished race, in words, a line at a time. */
export function reportOf(run: RaceRun): string[] {
  const percent = (n: number) => `${(100 * n).toFixed(1)}%`;
  return run.models.flatMap((m) => {
    const how = m.rightRate === null ? "no answer" : `right ${m.right} of ${m.asked - m.failed}, ${percent(m.rightRate)}, and no lower than ${percent(m.lowestRate ?? 0)}`;
    const out = [`  ${m.id}: ${how}${m.failed ? `, ${m.failed} failed` : ""}. ${cents(m.spentUsd)}. ${timeOf(run, m.id)}`];
    if (m.misses) {
      const { oneLow, oneHigh, moreLow, moreHigh } = m.misses;
      out.push(`    Of its wrong ones: ${oneLow} one level low, ${oneHigh} one level high, ${moreLow + moreHigh} two or more (${moreLow} low, ${moreHigh} high).`);
    }
    const beside = run.sameAs?.models.find((x) => x.id === m.id);
    if (beside) out.push(`    On the ${beside.cases} cases both answered, it was right on ${beside.right}, and ${run.sameAs?.rule} was right on ${beside.wasRight}.`);
    if (m.sides) {
      for (const answer of ["yes", "no"] as const) {
        const s = m.sides[answer];
        out.push(`    On ${answer}: right ${s.right} of ${s.cases}${s.lowestRate === null ? "" : `, and no lower than ${percent(s.lowestRate)}`}. ${sideWords(s, answer)}`);
      }
      if (m.letPast !== null && m.letPast !== undefined) out.push(`    A sure no would have let ${m.letPast} real ${m.letPast === 1 ? "yes" : "yeses"} past.`);
      return out;
    }
    return [...out, ...proposes(m).map((w) => `    ${w}`)];
  });
}
