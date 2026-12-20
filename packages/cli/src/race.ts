// The commands that bring in cases and race models on them. Cases are people's words: they stay in cases/, which git never
// holds. A race says what it costs, and runs only with --go and a --cap.
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, isAbsolute, join, relative } from "node:path";

import { PostgresStore, TicketStore, type LabeledCase } from "@eve-lines/lane";
import { caseFileOf, casesFor, casesOfRace, closedIssues, issuesByNumber, fromTaps, gatewayAsk, gitHubIssue, listModels, MOCK_MODEL, mockAsk, parseRaceRun, planRace, readWords, runRace, type Case, type CaseFile, type RaceModel, type RaceRun, type SameAs } from "@eve-lines/race";
import { exceptionsOf, readRuleset, type RuleState, type Ruleset } from "@eve-lines/rules";
import { diskRepo } from "@eve-lines/rules/disk";
import { parseCaseLabels } from "@eve-lines/shapes";

import { Stop, type Flags, type Io } from "./cli.ts";

const cents = (usd: number) => `${(usd * 100).toFixed(2)} cents`;
const mock = (io: Io) => io.env.LINES_DECISION_MODEL === "mock";
const gitHub = (io: Io) => ({ token: io.env.GITHUB_TOKEN, ...(io.send ? { send: io.send } : {}) });

async function ruleset(io: Io): Promise<{ set: Ruleset; files: Readonly<Record<string, string>> }> {
  const { files } = await diskRepo(io.root).read();
  return { set: await readRuleset(files), files };
}

function readCases(io: Io, file: string): { file: CaseFile; path: string } {
  const tries = isAbsolute(file) ? [file] : [join(io.root, file), join(io.root, "cases", file), join(io.root, "cases", `${file}.json`)];
  const path = tries.find((p) => existsSync(p));
  if (path === undefined) throw new Stop(`There is no file ${file}.`);
  try {
    return { file: caseFileOf(readFileSync(path, "utf8")), path: relative(io.root, path).replaceAll("\\", "/") };
  } catch (error) {
    throw new Stop((error as Error).message);
  }
}

const foldOf = (r: RuleState, files: Readonly<Record<string, string>>) => {
  const text = files[`rules/${r.id}/cases.json`];
  return text === undefined ? null : parseCaseLabels(JSON.parse(text));
};
const casesOf = (file: CaseFile, r: RuleState, files: Readonly<Record<string, string>>) => casesFor(file, r.rule, foldOf(r, files));

/** How many cases a file holds for each rule, by option. */
async function count(io: Io, file: CaseFile, path: string): Promise<void> {
  const { set, files } = await ruleset(io);
  io.say(`${path}: ${file.cases.length} cases, ${file.from}.`);
  for (const r of set.rules) {
    const found = casesOf(file, r, files);
    if (found.length) io.say(`  ${r.id}: ${found.length} (${r.rule.options.map((o) => `${o.id} ${found.filter((c) => c.truth === o.id).length}`).join(", ")})`);
  }
}

function keep(io: Io, name: string, file: CaseFile): string {
  mkdirSync(join(io.root, "cases"), { recursive: true });
  const path = join(io.root, "cases", name);
  writeFileSync(`${path}.new`, `${JSON.stringify(file, null, 2)}\n`);
  renameSync(`${path}.new`, path);
  return `cases/${name}`;
}

/** Every case the owner's taps labeled, from wherever the Brief keeps them. */
async function taps(io: Io): Promise<LabeledCase[]> {
  if (!io.env.DATABASE_URL) return new TicketStore(join(io.root, io.env.LINES_STORE_DIR ?? "agents/brief/.lines")).labeledCases();
  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString: io.env.DATABASE_URL });
  try {
    await client.connect();
    return await new PostgresStore({ query: (text, params) => client.query(text, params as unknown[]) }).labeledCases();
  } catch (error) {
    // Its name alone: a message can hold the address, and the address holds a password.
    throw new Stop(`The database at DATABASE_URL could not be read (${error instanceof Error ? error.name : "unknown"}).`);
  } finally {
    await client.end().catch(() => {});
  }
}

export async function cases(io: Io, flags: Flags, [how, what]: readonly string[]): Promise<number> {
  if (how === "from") {
    if (what === undefined) throw new Stop("Say which repo: lines cases from <owner/repo>.");
    const most = flags.most === undefined ? 1000 : Number(flags.most);
    if (!Number.isInteger(most) || most < 1) throw new Stop("--most is a whole number.");
    const { read, ...file } = await closedIssues(what, gitHub(io), most);
    io.say(readWords(read));
    await count(io, file, keep(io, `${what.replace("/", "-")}.json`, file));
    return 0;
  }
  if (how === "taps") {
    const found = await taps(io);
    const file = await fromTaps(found, (subject) => gitHubIssue(subject, gitHub(io)));
    if (file.cases.length === 0) throw new Stop(found.length ? "None of your taps says what is right on an issue that is still there." : "You have not tapped a card yet.");
    await count(io, file, keep(io, "taps.json", file));
    return 0;
  }
  if (how !== undefined) {
    const { file, path } = readCases(io, how);
    await count(io, file, path);
    return 0;
  }
  const dir = join(io.root, "cases");
  const names = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")) : [];
  let shown = 0;
  for (const name of names) {
    // Another file of someone's may sit there. Only a cases file is counted.
    let file: CaseFile;
    try {
      file = caseFileOf(readFileSync(join(dir, name), "utf8"));
    } catch {
      continue;
    }
    await count(io, file, `cases/${name}`);
    shown++;
  }
  if (shown === 0) io.say("No cases yet. Bring some in: lines cases from <owner/repo>, or lines cases taps. Or write cases/mine.json, as packages/race/README.md says.");
  return 0;
}

export async function models(io: Io): Promise<number> {
  const list = mock(io) ? [MOCK_MODEL] : await modelList(io);
  for (const m of [...list].sort((a, b) => a.id.localeCompare(b.id, "en"))) {
    const price = m.usdPerCall > 0 ? `$${m.usdPerCall} a call` : `$${(m.usdPerInputToken * 1e6).toFixed(3)} a million tokens`;
    io.say(`${m.id.padEnd(36)} ${price.padEnd(28)} ${m.zeroDataRetention === "none" ? "keeps what it is sent" : "keeps nothing"}`);
  }
  return 0;
}

export async function modelList(io: Io): Promise<RaceModel[]> {
  try {
    return await listModels(io.send);
  } catch (error) {
    throw new Stop((error as Error).message);
  }
}

const RACES = "cases/race";

/** A rule's newest race, or the one named. */
export function latestRun(io: Io, id: string, named?: string): { run: RaceRun; path: string } | null {
  const dir = join(io.root, RACES);
  const read = (path: string): RaceRun | null => {
    try {
      const run = parseRaceRun(JSON.parse(readFileSync(path, "utf8")));
      return run.rule === id ? run : null;
    } catch {
      return null;
    }
  };
  if (named !== undefined) {
    const path = [isAbsolute(named) ? named : join(io.root, named), join(dir, named)].find((p) => existsSync(p));
    const run = path === undefined ? null : read(path);
    if (run === null) throw new Stop(`${named} is not a race of ${id}.`);
    return { run, path: relative(io.root, path as string).replaceAll("\\", "/") };
  }
  if (!existsSync(dir)) return null;
  const found = readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .flatMap((f) => {
      const run = read(join(dir, f));
      return run ? [{ run, path: `${RACES}/${f}` }] : [];
    });
  // The newest, and a real one before the mock's: a try with no model never stands in for a race.
  const mocked = (f: { run: RaceRun }) => f.run.models.every((m) => m.id === MOCK_MODEL.id);
  return found.sort((a, b) => Number(mocked(a)) - Number(mocked(b)) || Date.parse(b.run.ranAt) - Date.parse(a.run.ranAt))[0] ?? null;
}

/** How long one model's calls took, from the race's own rows: the call at the middle, and all of them added up. */
export function timeOf(run: Pick<RaceRun, "rows">, model: string): string {
  const ms = run.rows.filter((r) => r.model === model).map((r) => r.ms).sort((a, b) => a - b);
  if (ms.length === 0) return "No call was timed.";
  const s = (n: number) => `${(n / 1000).toFixed(1)} s`;
  return `A call took ${s(ms[Math.floor(ms.length / 2)] ?? 0)} at the middle, and ${s(ms.reduce((a, b) => a + b, 0))} in all.`;
}

/** A finished race, in words. */
function report(io: Io, run: RaceRun): void {
  for (const m of run.models) {
    const how = m.rightRate === null ? "no answer" : `right ${m.right} of ${m.asked - m.failed}, ${(100 * m.rightRate).toFixed(1)}%, and no lower than ${(100 * (m.lowestRate ?? 0)).toFixed(1)}%`;
    io.say(`  ${m.id}: ${how}${m.failed ? `, ${m.failed} failed` : ""}. ${cents(m.spentUsd)}. ${timeOf(run, m.id)}`);
    if (m.misses) {
      const { oneLow, oneHigh, moreLow, moreHigh } = m.misses;
      io.say(`    Of its wrong ones: ${oneLow} one level low, ${oneHigh} one level high, ${moreLow + moreHigh} two or more (${moreLow} low, ${moreHigh} high).`);
    }
    const beside = run.sameAs?.models.find((x) => x.id === m.id);
    if (beside) io.say(`    On the ${beside.cases} cases both answered, it was right on ${beside.right}, and ${run.sameAs?.rule} was right on ${beside.wasRight}.`);
    if (m.sides) {
      for (const answer of ["yes", "no"] as const) {
        const s = m.sides[answer];
        io.say(`    On ${answer}: right ${s.right} of ${s.cases}${s.lowestRate === null ? "" : `, and no lower than ${(100 * s.lowestRate).toFixed(1)}%`}. ${s.line === null ? `No lines: ${s.why}` : `It would suggest at ${s.line.call}${s.line.file !== null ? `, and ${answer === "yes" ? "file" : "do nothing, without asking,"} at ${s.line.file}` : s.fileWants ? `. A file line needs about ${s.fileWants} more it answers ${answer}` : ""}.`}`);
      }
      if (m.letPast !== null && m.letPast !== undefined) io.say(`    A sure no would have let ${m.letPast} real ${m.letPast === 1 ? "yes" : "yeses"} past.`);
      continue;
    }
    io.say(m.line === null ? `    No lines: ${m.why}` : `    It would suggest at ${m.line.call}${m.line.file === null ? ", and file nothing" : `, and file at ${m.line.file}`}.`);
  }
}

type Row = RaceRun["rows"][number];

/** How often a running race says how it is going. */
export const PROGRESS_MS = 3000;

/** How a race is going, in one line: calls back, how many failed and most often how, and what it has spent so far. */
export function progressLine(rows: readonly Row[], calls: number): string {
  const failed = new Map<string, number>();
  for (const r of rows) if (r.error !== null) failed.set(r.error, (failed.get(r.error) ?? 0) + 1);
  const most = [...failed].sort((a, b) => b[1] - a[1])[0];
  const count = [...failed.values()].reduce((n, k) => n + k, 0);
  const spent = rows.reduce((sum, r) => sum + (r.usd ?? 0), 0);
  return `  ${rows.length} of ${calls} calls back, ${count} failed${most ? `, most as ${most[0]} (${most[1]})` : ""}. ${cents(spent)} spent so far.`;
}

/** Says the progress line every few seconds while a race runs, whether or not a call has come back since. */
export function progress(io: Io, calls: number, everyMs = PROGRESS_MS): { onRow: (row: Row) => void; stop: () => void } {
  const rows: Row[] = [];
  const timer = setInterval(() => io.say(progressLine(rows, calls)), everyMs);
  timer.unref?.();
  return { onRow: (row) => void rows.push(row), stop: () => clearInterval(timer) };
}

interface Found {
  readonly cases: readonly Case[];
  readonly from: CaseFile["from"];
  readonly path: string;
  readonly sameAs?: SameAs;
}

function fromFile(io: Io, name: string, state: RuleState, files: Readonly<Record<string, string>>): Found {
  const { file, path } = readCases(io, name);
  return { cases: casesOf(file, state, files), from: file.from, path };
}

/** The very cases another rule was last raced on: its recorded answers, and each issue's words read again from GitHub. */
async function fromRace(io: Io, other: string, state: RuleState, files: Readonly<Record<string, string>>): Promise<Found> {
  const found = latestRun(io, other);
  if (found === null) throw new Stop(`${other} has not been raced here, so there are no cases of its to use.`);
  const got = await casesOfRace({ race: found.run, rule: state.rule, labels: foldOf(state, files), read: (ids) => issuesByNumber(ids, gitHub(io)) });
  if ("why" in got) throw new Stop(got.why);
  return { ...got, path: `${other}'s race, ${found.path}` };
}

export async function race(io: Io, flags: Flags, id: string): Promise<number> {
  const { set, files } = await ruleset(io);
  const state = set.rules.find((r) => r.id === id);
  if (!state) throw new Stop(`There is no rule ${id}.`);
  if (state.state === "draft") throw new Stop(`${id} is a draft. Accept it before you race it: lines accept ${id}.`);
  const same = flags["same-as"];
  if (flags.cases === undefined && same === undefined) throw new Stop(`Say which cases: lines race ${id} --cases <file> --models <id,id>.`);
  if (flags.cases !== undefined && same !== undefined) throw new Stop("Say --cases, or --same-as, and not both.");

  let chosen: RaceModel[];
  if (mock(io)) chosen = [MOCK_MODEL];
  else {
    const wanted = (flags.models ?? "").split(",").map((m) => m.trim()).filter(Boolean);
    if (wanted.length === 0) throw new Stop("Say which models: --models <id,id>. lines models lists them.");
    const list = await modelList(io);
    chosen = wanted.map((m) => {
      const found = list.find((x) => x.id === m);
      if (!found) throw new Stop(`The gateway lists no decision model ${m}. lines models says what it does.`);
      return found;
    });
  }

  const { cases, from, path, sameAs } = same === undefined ? fromFile(io, flags.cases as string, state, files) : await fromRace(io, same, state, files);
  const planned = planRace({ rule: state.rule, cases, from, models: chosen, exceptions: exceptionsOf(set, files, id), sameAs });
  if ("why" in planned) throw new Stop(planned.why);
  const { plan } = planned;
  io.say(`${id}, on ${plan.cases.length} cases from ${path}: ${state.rule.options.map((o) => `${o.id} ${plan.byOption[o.id]}`).join(", ")}.`);
  if (sameAs) io.say(`  The right answers are the ones ${sameAs.race.rule}'s race recorded on ${sameAs.race.ranAt.slice(0, 10)}. Each issue's words were read just now, so some may have been edited since.${sameAs.left ? ` ${sameAs.left} of its cases are left out: the issue is gone, moved, or could not be read.` : ""}`);
  for (const d of plan.dropped) io.say(`  ${d.why}`);
  for (const m of plan.models) io.say(`  ${m.id}: ${m.calls} calls, about ${cents(m.usd)}.`);
  io.say(`About ${cents(plan.estimateUsd)} in all.`);
  if (plan.cases.length < 35) io.say("That is few. A line needs about 35 cases above it, most of them right, so it may propose none.");
  if (!flags.go) {
    io.say("Nothing was called. To run it: add --go --cap <dollars>, the most it may spend.");
    return 0;
  }
  const capUsd = flags.cap === undefined ? Number.NaN : Number(flags.cap.replace(/^\$/, ""));
  if (flags.cap === undefined || !Number.isFinite(capUsd)) throw new Stop("Set a cap, in dollars: --cap 0.25. It stops before it passes that. Nothing was called.");
  if (!mock(io) && !io.env.AI_GATEWAY_API_KEY && !io.env.VERCEL_OIDC_TOKEN) throw new Stop("Set AI_GATEWAY_API_KEY first: your own key, from Vercel's AI Gateway. Nothing was called.");

  mkdirSync(join(io.root, RACES), { recursive: true });
  const name = `${id}-${io.now().toISOString().replace(/[:.]/g, "-")}`;
  const out = `${RACES}/${name}.json`;
  const going = progress(io, plan.models.reduce((n, m) => n + m.calls, 0));
  const result = await runRace(plan, {
    capUsd,
    ask: mock(io) ? mockAsk : gatewayAsk(io.env.AI_GATEWAY_API_KEY),
    report: out,
    now: io.now,
    // Each row as it comes, so a run that is cut off keeps what it paid for.
    onRow: (row) => {
      appendFileSync(join(io.root, RACES, `${name}.partial.jsonl`), `${JSON.stringify(row)}\n`);
      going.onRow(row);
    },
  }).finally(going.stop);
  if ("why" in result) throw new Stop(result.why);
  const { run } = result;
  writeFileSync(join(io.root, out), `${JSON.stringify(run, null, 2)}\n`);
  if (run.unbilled) io.say(`${run.unbilled} answers came with no bill, so what was really spent may be more. The gateway's own page says.`);
  io.say(`Raced. ${cents(run.spentUsd)} spent, of a cap of ${cents(run.capUsd)}.${run.stopped ? ` ${run.stopped}` : ""}`);
  report(io, run);
  io.say(`Kept in ${out}. ${run.models.some((m) => m.line || m.sides?.yes.line || m.sides?.no.line) ? `To sign: lines sign ${id}.` : `${id} keeps asking.`}`);
  return 0;
}

export const runName = (path: string): string => basename(path, ".json");
