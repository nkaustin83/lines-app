// lines watch: a race that was already run, replayed. It calls no model and writes nothing. At a keyboard, on a terminal, it is drawn, and
// the package that draws it is loaded only then: no other command waits on it, or breaks with it. Anywhere else it is the race's result in
// words, as lines race says it at the end, so an agent gets text and a pipe is never filled with drawing.
import { readFileSync } from "node:fs";

import { parseRaceRun, reportOf, type RaceRun } from "@eve-lines/race";
import { readRuleset } from "@eve-lines/rules";
import { diskRepo } from "@eve-lines/rules/disk";

import { Stop, type Flags, type Io } from "./cli.ts";
import { database, latestRun, newest } from "./race.ts";

interface Kept {
  readonly run: RaceRun;
  readonly kept: string;
  readonly madeUp: boolean;
}

/** The race that ships with Lines, for someone who has raced nothing yet. */
const MADE_UP = new URL("../../shapes/examples/race.made-up.json", import.meta.url);

type Query = (text: string, params?: readonly unknown[]) => Promise<readonly Record<string, unknown>[]>;

/** A rule's races that were pressed on the web, newest first. One that is not in a race's shape is passed over, as latestRun does a file. */
export async function racesIn(query: Query, id: string): Promise<Kept[]> {
  const rows = await query("select id::text as id, run from lines_races where rule = $1 and run is not null order by started_at desc limit 20", [id]);
  return rows.flatMap(({ id: row, run }) => {
    try {
      return [{ run: parseRaceRun(run), kept: `your database, lines_races ${String(row).slice(0, 8)}`, madeUp: false }];
    } catch {
      return [];
    }
  });
}

/** The database is there for someone who has set DATABASE_URL. Where it cannot be read, that is said, and the files are looked at alone. */
async function webRaces(io: Io, id: string): Promise<Kept[]> {
  if (!io.env.DATABASE_URL) return [];
  try {
    return await database(io, (query) => racesIn(query, id));
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    io.say(`${error.message} So only the races in cases/race are looked at.`);
    return [];
  }
}

/** Every rule here, when this one is not among them. Null when it is, in any state: its own file may be the one that cannot be read. */
async function rulesWithout(io: Io, id: string): Promise<string[] | null> {
  try {
    const { rules, problems } = await readRuleset((await diskRepo(io.root).read()).files);
    return rules.some((r) => r.id === id) || problems.some((p) => p.file.startsWith(`rules/${id}/`)) ? null : rules.map((r) => r.id);
  } catch {
    // The rules cannot be read at all, so nothing is said of them.
    return null;
  }
}

async function find(io: Io, id: string | undefined): Promise<Kept> {
  if (id === undefined) return { run: parseRaceRun(JSON.parse(readFileSync(MADE_UP, "utf8"))), kept: "packages/shapes/examples/race.made-up.json", madeUp: true };
  const here = latestRun(io, id);
  const all = [...(here ? [{ run: here.run, kept: here.path, madeUp: false }] : []), ...(await webRaces(io, id))];
  const found = newest(all);
  if (found) return found;
  // A race is looked for first, so one that is kept still plays after its rule is gone.
  const others = await rulesWithout(io, id);
  if (others) throw new Stop(`There is no rule ${id}.${others.length ? ` There is: ${others.join(", ")}.` : ""} lines watch alone replays a made-up race.`);
  throw new Stop(`There is no kept race of ${id}. lines race ${id} runs one, and lines watch alone replays a made-up one.`);
}

const LOOKS = ["paper", "night"] as const;

export async function watch(io: Io, flags: Flags, rest: readonly string[]): Promise<number> {
  if (flags["check-font"]) {
    // How this terminal's font draws the dots and the squares. It reads no race, no case and no setting, and loads no framework.
    if (rest.length) throw new Stop("--check-font takes no rule: lines watch --check-font.");
    const { fontCheck } = await import("@eve-lines/watch/font");
    for (const line of fontCheck()) io.say(line);
    return 0;
  }
  if (rest.length > 1) throw new Stop("Say one rule, or none: lines watch <rule>.");
  const look = LOOKS.find((l) => l === flags.look);
  if (flags.look !== undefined && look === undefined) throw new Stop("--look is paper, or night.");
  const { run, kept, madeUp } = await find(io, rest[0]);
  const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date(run.ranAt));
  if (!io.person || !io.screen) {
    io.say(`${run.rule}'s race of ${date}.${madeUp ? " A made-up race." : ""} No model is called.`);
    for (const line of reportOf(run)) io.say(line);
    io.say(`Kept in ${kept}.`);
    return 0;
  }
  const { watch: replay } = await import("@eve-lines/watch");
  return await replay({ run, kept, madeUp, date, look, still: flags.still, ...(flags.blocks ? { blocks: true } : {}) }, io.env);
}
