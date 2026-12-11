import type { BandResult, Job, Line, Reading } from "./types.ts";

/**
 * The one function that turns numbers into a band.
 *
 * No open line, a missing number, or a model that is not the pinned one
 * returns the floor. An action with an outside effect, or with no Undo,
 * never files, whatever the score. Neither does an ask-only option.
 */
export function band(reading: Reading, job: Job, line: Line | null): BandResult {
  if (line == null) {
    return { band: "unsure", floor: true, reason: "line-closed" };
  }
  if (reading.pick === null || reading.probability === null) {
    return { band: "unsure", floor: true, reason: "missing-number" };
  }
  if (reading.modelId !== line.model) {
    return { band: "unsure", floor: true, reason: "model-mismatch" };
  }
  const p = reading.probability;
  if (line.file !== null && p >= line.file) {
    if (!job.undo || job.outsideEffect) {
      return { band: "likely", floor: false, reason: "file-needs-undo" };
    }
    if (job.askOnly?.includes(reading.pick)) {
      return { band: "likely", floor: false, reason: "ask-only-option" };
    }
    return { band: "sure", floor: false, reason: "above-file-line" };
  }
  if (p >= line.call) {
    return { band: "likely", floor: false, reason: "above-call-line" };
  }
  return { band: "unsure", floor: false, reason: "below-call-line" };
}
