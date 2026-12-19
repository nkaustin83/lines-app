import type { BandResult, FlagLines, Job, Line, Reading } from "./types.ts";

/** Whether these are a Flag's lines, by side, and not one rule's one line. */
export const isFlagLines = (line: Line | FlagLines): line is FlagLines => "yes" in line;

/**
 * The one function that turns numbers into a band.
 *
 * No open line, a missing number, or a model that is not the pinned one
 * returns the floor. An action with an outside effect, or with no Undo,
 * never files, whatever the score. Neither does an ask-only option.
 *
 * A Flag is held to the line of the side that answered. A side the owner has not signed asks, and the rule is not at its
 * floor: it was asked, and its numbers are kept. A sure no does nothing, so it needs neither an Undo nor the check on what
 * reaches outside. By Nate's order of Dec 18 and the orchestrator's calls on it.
 *
 * A missing confidence is never a missing number: no band reads it.
 */
export function band(reading: Reading, job: Job, line: Line | FlagLines | null): BandResult {
  // A line of the wrong shape for the rule is no line.
  if (line == null || isFlagLines(line) !== (job.form === "flag")) {
    return { band: "unsure", floor: true, reason: "line-closed" };
  }
  if (reading.pick === null || reading.probability === null) {
    return { band: "unsure", floor: true, reason: "missing-number" };
  }
  if (reading.modelId !== line.model) {
    return { band: "unsure", floor: true, reason: "model-mismatch" };
  }
  const no = isFlagLines(line) && reading.pick === "no";
  const held = isFlagLines(line) ? (no ? line.no : line.yes) : line;
  if (held === null) {
    return { band: "unsure", floor: false, reason: "side-closed" };
  }
  const p = reading.probability;
  if (held.file !== null && p >= held.file) {
    if (!no && (!job.undo || job.outsideEffect)) {
      return { band: "likely", floor: false, reason: "file-needs-undo" };
    }
    if (job.askOnly?.includes(reading.pick)) {
      return { band: "likely", floor: false, reason: "ask-only-option" };
    }
    return { band: "sure", floor: false, reason: "above-file-line" };
  }
  if (p >= held.call) {
    return { band: "likely", floor: false, reason: "above-call-line" };
  }
  return { band: "unsure", floor: false, reason: "below-call-line" };
}
