// A race as the base's run feed reads it: each progress write the server keeps, numbered from 0, is one progress event of the race's
// run. Planning's shell order, Part 3: "a race (each batch of calls back is a progress event, so the pane shows it live ...)" and
// "This feed is also what the race's cars move by." The cars move by these same writes now (race-motion.ts); the Work pane, when
// Part 3 builds it, lists them. Numbers only: never a case.
import type { ProgressEvent, RunStage } from "@wxbase/contracts";

import type { RaceProgress } from "./race-track.tsx";

/** A race's run, as the feed names it: the race's own id. */
export const raceRunOf = (raceId: string) => `race:${raceId}`;

/**
 * One write of a race's progress as a progress event, or null for a write kept before writes were numbered. `ended` is the race's
 * end, if it has one: its last write is then done, or failed when no call came back.
 */
export function raceEvent(raceId: string, rule: string, p: RaceProgress, ended: { why: string | null } | null = null): ProgressEvent | null {
  if (typeof p.seq !== "number" || typeof p.at !== "number") return null;
  const failed = p.models.reduce((n, m) => n + m.failed, 0);
  const stage: RunStage = !ended ? "working" : p.back > failed ? "done" : "failed";
  const says = !ended ? `Racing models on ${rule}: ${p.back} of ${p.calls} calls back.` : ended.why ? `The race of ${rule} ended: ${p.back} of ${p.calls} calls came back. ${ended.why}` : `The race of ${rule} finished: ${p.back} of ${p.calls} calls came back.`;
  return { run: raceRunOf(raceId), seq: p.seq, at: new Date(p.at).toISOString(), stage, says, partial: { done: p.back, total: p.calls, failed } };
}
