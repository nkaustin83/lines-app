// What the book of runs reads of this Lines' server: the races, and the last Brief. Each read ends in the time one may take, and one that
// fails says why, so Runs never says that there are none when it only could not ask.
import type { Race, RaceDoor, Refusal } from "../ruleset/race.ts";
import type { BriefToday } from "../seam/runs.ts";
import { READ_MS, within } from "./in-time.ts";
import { lastBrief } from "./shell-now.ts";

const inTime = <T>(most: number, of: (signal: AbortSignal) => Promise<T | Refusal>): Promise<T | Refusal> => within(most, of).catch((e: Error) => ({ why: e.message }));

export const runsRead = (races: Pick<RaceDoor, "look"> | undefined, get: typeof fetch, most = READ_MS): { races?: () => Promise<readonly Race[] | Refusal>; brief: () => Promise<BriefToday | Refusal> } => ({
  ...(races ? { races: () => inTime<readonly Race[]>(most, (signal) => races.look(undefined, signal).then((l) => ("why" in l ? l : l.races))) } : {}),
  brief: () => inTime(most, (signal) => lastBrief(get, signal)),
});
