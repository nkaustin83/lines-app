// The commands that write a rule or give a yes. Each reads the ruleset, shows the owner what their yes does, waits for the
// rule's name, and writes only when nothing moved since.
import { execFileSync } from "node:child_process";

import { linesToSign, missedYesesOf, MOCK_MODEL, pickModel, type Answer, type RaceRun } from "@eve-lines/race";
import { askedRuleIds, briefListOf, briefRuleIds, briefRulesSource, fileLineOf, GENERATED, giveException, giveYes, ownerChange, readRuleset, saveDraft, type Ask, type Files, type Ruleset, type RuleState } from "@eve-lines/rules";
import { diskRepo } from "@eve-lines/rules/disk";
import { doesOf, formOf, FORMS, LEVELS, parseOwner, type Form, type SignedLine } from "@eve-lines/shapes";

import { Stop, type Flags, type Io } from "./cli.ts";
import { latestRun, modelList } from "./race.ts";

/** A time with this machine's offset, as a yes is kept. */
export function localTime(d: Date): string {
  const off = -d.getTimezoneOffset();
  const two = (n: number) => String(Math.trunc(Math.abs(n))).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}${off < 0 ? "-" : "+"}${two(off / 60)}:${two(off % 60)}`;
}

const percent = (x: number) => `${(100 * x).toFixed(1)}%`;

/** The ruleset, its files, and the owner, who must be someone. */
async function owned(io: Io): Promise<{ files: Files; at: string; set: Ruleset; owner: string }> {
  const { files, at } = await diskRepo(io.root).read();
  const set = await readRuleset(files);
  if (set.owner === null) throw new Stop("No one owns this copy yet. Run lines init first.");
  return { files, at, set, owner: set.owner };
}

function ruleOf(set: Ruleset, id: string): RuleState {
  const found = set.rules.find((r) => r.id === id);
  if (found) return found;
  const problem = set.problems.find((p) => p.file.startsWith(`rules/${id}/`));
  throw new Stop(problem ? `${problem.file}: ${problem.problem}` : `There is no rule ${id}.${set.rules.length ? ` There is: ${set.rules.map((r) => r.id).join(", ")}.` : ""}`);
}

/** Waits for the owner to type the rule's name. Anything else is no. */
async function typed(io: Io, id: string, what: string): Promise<string> {
  if (!io.person) throw new Stop(`A yes is yours to type, so nothing piped in gives one. Run this in a terminal of your own. In Git Bash on Windows, use PowerShell. Nothing was done.`);
  const said = await io.ask(`Type ${id} to ${what}:`);
  if (said?.trim().toLowerCase() !== id) throw new Stop("Nothing was done.");
  return said;
}

/** What this rule needs that git does not have yet: who owns the copy, the lists, and the rule's own folder. */
function leans(io: Io, id: string): string[] {
  try {
    const out = execFileSync("git", ["status", "--porcelain", "-z", "--untracked-files=all", "--", "config/owner.json", "rules/lists.json", "rules/brief.json", `rules/${id}`], { cwd: io.root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    // Each is two letters, a space, and its path. A path here is one of the ruleset's, so none is quoted or renamed.
    return out.split("\0").filter(Boolean).map((e) => e.slice(3));
  } catch {
    return [];
  }
}

/** Writes what a yes changes, and says how to put it in git. */
async function put(io: Io, flags: Flags, id: string, files: Readonly<Record<string, string | null>>, message: string, at: string): Promise<void> {
  await diskRepo(io.root).write({ files, message }, at);
  const paths = [...new Set([...Object.keys(files), ...leans(io, id)])];
  if (!flags.commit) {
    io.say(`Written: ${paths.join(", ")}.`);
    io.say("It is on this machine. Commit it and push it, and your next deploy runs it.");
    return;
  }
  try {
    const git = (...args: string[]) => execFileSync("git", args, { cwd: io.root, stdio: ["ignore", "pipe", "pipe"] });
    // These files alone, whatever else is changed or staged.
    git("add", "--", ...paths);
    git("commit", "--only", "--quiet", "-m", message, "--", ...paths);
  } catch {
    io.say(`Written: ${paths.join(", ")}. git would not commit it, so do that yourself.`);
    return;
  }
  io.say("Written, and committed. Push it, and your next deploy runs it.");
}

export async function init(io: Io, flags: Flags): Promise<number> {
  const repo = diskRepo(io.root);
  const { files, at } = await repo.read();
  const set = await readRuleset(files);
  if (set.owner !== null && flags.owner === undefined) {
    io.say(`${set.owner} owns this copy. To change that: lines init --owner <GitHub handle>.`);
    return 0;
  }
  const handle = (flags.owner ?? (await io.ask("Your GitHub handle:")) ?? "").trim().replace(/^@/, "");
  const owner = ((): string => {
    try {
      const parsed = parseOwner({ github: handle }).github;
      if (parsed !== null) return parsed;
    } catch {
      // Said below.
    }
    throw new Stop(handle === "" ? "Nothing was done." : `${handle} is not a GitHub handle.`);
  })();
  // The one change to owner.json, the setup page's too: packages/rules' ownerChange, so the two paths never drift.
  let change = await ownerChange(files, { github: owner });
  if (!change.ok && change.same !== true && set.owner !== null) {
    io.say(`This copy is ${set.owner}'s. Every rule they accepted turns back into a draft, and every line they signed closes.`);
    if ((await io.ask(`Type ${owner} to make it yours:`))?.trim().toLowerCase() !== owner.toLowerCase()) throw new Stop("Nothing was done.");
    change = await ownerChange(files, { github: owner }, { replace: true });
  }
  if (!change.ok && change.same === true) {
    io.say(`${owner} owns this copy already. Nothing was changed.`);
    return 0;
  }
  if (!change.ok) throw new Stop(change.why);
  const next = { ...files, ...change.files };
  await repo.write({ files: change.files, message: change.message }, at);
  io.say(`${owner} owns this copy. Only their yes counts.`);
  const theirs = (await readRuleset(next)).rules.filter((r) => r.acceptedBySomeoneElse !== null);
  if (theirs.length) io.say(`It comes with ${theirs.length} rules someone else accepted: ${theirs.map((r) => r.id).join(", ")}. To you each is a draft. Accept the ones you want, and delete the rest.`);
  io.say("Next: lines new <rule>, or lines accept <rule>. And lines setup, for your Slack and your repo.");
  return 0;
}

/** What a rule does now, in words. */
function doing(r: RuleState): string {
  if (r.changedSinceAccepted) return "a draft: its words changed since you accepted it";
  if (r.state === "draft") return r.acceptedBySomeoneElse ? `a draft: ${r.acceptedBySomeoneElse} accepted it, and you have not` : "a draft";
  if (r.off) return "off";
  const [first] = r.lines;
  if (first === undefined) return r.rule.floor === "skip" ? "accepted: it adds nothing until you sign its lines" : "accepted: it asks";
  if (r.rule.form !== "flag") return `signed for ${first.model}: it suggests at ${first.call}${first.file === null ? "" : `, and files at ${first.file}`}`;
  const side = (answer: Answer) => {
    const l = r.lines.find((x) => x.answer === answer);
    return l === undefined ? `on ${answer} it asks` : `on ${answer} it suggests at ${l.call}${l.file === null ? "" : `, and ${answer === "yes" ? "files" : "does nothing, without asking,"} at ${l.file}`}`;
  };
  return `signed for ${first.model}: ${side("yes")}; ${side("no")}`;
}

/** What each type is, in words a person picks from. */
const TYPES: Readonly<Record<Form, string>> = { sort: "pick one of some options", flag: "a yes or no", rate: "a level on a scale, lowest first" };

export async function status(io: Io): Promise<number> {
  const { files } = await diskRepo(io.root).read();
  const set = await readRuleset(files);
  io.say(set.owner === null ? "No one owns this copy yet. Run lines init." : `Owner: ${set.owner}.`);
  if (set.rules.length === 0) io.say("No rules yet. Write one: lines new <rule>.");
  const wide = Math.max(0, ...set.rules.map((r) => r.id.length));
  for (const r of set.rules) io.say(`  ${r.id.padEnd(wide)}  ${doing(r)}`);
  for (const p of set.problems) io.say(`  ! ${p.file}: ${p.problem}`);
  if (files[GENERATED] !== undefined) {
    const ids = await briefRuleIds(files);
    io.say(`The Brief runs: ${ids.join(", ") || "no rule yet"}.`);
    const asked = await askedRuleIds(files);
    if (asked.length) io.say(`Only when asked: ${asked.join(", ")}.`);
    if (files[GENERATED].replaceAll("\r\n", "\n") !== (await briefRulesSource(files))) io.say("Its list is stale. Run lines brief.");
  }
  return set.problems.length ? 1 : 0;
}

export async function newRule(io: Io, id: string): Promise<number> {
  const { files, at, set } = await owned(io);
  if (set.rules.some((r) => r.id === id) || files[`rules/${id}/rule.json`] !== undefined) throw new Stop(`There is a rule ${id} already. Edit rules/${id}/rule.json, or lines delete ${id}.`);
  const say = async (question: string) => (await io.ask(question))?.trim() ?? "";
  const form = ((await say(`What type is it? ${FORMS.map((f) => `${f}: ${TYPES[f]}`).join(". ")}. Leave it empty for sort:`)).toLowerCase() || "sort") as Form;
  if (!FORMS.includes(form)) throw new Stop(`There is no type ${form}. It is a sort, a flag, or a rate. Nothing was written.`);
  const where = (await say("Where does it run? brief: in the Brief, on new GitHub issues. asked: only when asked. Leave it empty for brief:")).toLowerCase() || "brief";
  if (where !== "brief" && where !== "asked") throw new Stop("It runs in the brief, or only when asked. Nothing was written.");
  const question = await say(form === "flag" ? "What does it ask? A yes or no, in one line, such as: Is this issue a bug report?" : "What does it ask, in one line?");
  const options: { id: string; sentence: string }[] = [];
  if (form === "flag") for (const id of ["yes", "no"]) options.push({ id, sentence: await say(`What does ${id} mean, in one sentence?`) });
  else io.say(form === "rate" ? `Its levels, lowest first, ${LEVELS.fewest} to ${LEVELS.most} of them, one on each line, as: name: a sentence that says when it fits. An empty line ends it.` : "Its options, one on each line, as: name: a sentence that says when it fits. An empty line ends it.");
  if (form !== "flag") for (let line = await say(`  ${options.length + 1}.`); line !== ""; line = await say(`  ${options.length + 1}.`)) {
    const split = /^([a-z0-9-]+):\s*(\S.*)$/.exec(line);
    if (split) options.push({ id: split[1] as string, sentence: (split[2] as string).trim() });
    else io.say("  Like this: big: It is bigger than a breadbox.");
  }
  const wayOut = form === "sort" ? await say("Which option is for when none of the others fits? Leave it empty for none:") : "";
  const undo = /^y/i.test(await say("Can what it does be taken back? yes or no:"));
  const type = doesOf((await say("What does it do? label, route, or mark:")) || "label");
  const saved = await saveDraft(files, {
    rule: { kind: "lines-rule", version: 1, id, ...(form === "sort" ? {} : { form }), question, options, wayOut: wayOut || null, floor: type === "mark" ? "skip" : "ask", undo, outsideEffect: false, askOnly: wayOut ? [wayOut] : [], draftedBy: set.owner, acceptedBy: null, acceptedAt: null },
    labels: { kind: "lines-rule-labels", version: 1, project: set.briefOf?.project ?? "mine", workflow: set.briefOf?.workflow ?? "new-issues", type, ...(where === "asked" ? { runs: "asked" } : {}), tags: [] },
  });
  if (!saved.ok) throw new Stop(`${saved.why} Nothing was written.`);
  await diskRepo(io.root).write(saved, at);
  io.say(`rules/${id} is a draft. Read it, change it, then: lines accept ${id}.`);
  return 0;
}

/**
 * Where a rule runs: in the Brief, on each new issue, or only when asked. It is one of its labels, and not a word of it, so
 * it stays accepted and signed. The list the Brief and the ask tool read is written with it.
 */
export async function runsIn(io: Io, flags: Flags, id: string, where: string): Promise<number> {
  const { files, at, set } = await owned(io);
  const state = ruleOf(set, id);
  if (where !== "brief" && where !== "asked") throw new Stop(`${id} runs in the brief, or only when asked: lines runs ${id} brief, or lines runs ${id} asked.`);
  if (state.labels === null) throw new Stop(`${id} has no labels.json. Write it again: lines new ${id}.`);
  const { runs: _was, ...labels } = state.labels;
  if (where === "brief" && set.briefOf === null) throw new Stop("rules/brief.json does not say which project and workflow the Brief runs.");
  const next = where === "asked" ? { ...labels, runs: "asked" } : { ...labels, project: set.briefOf?.project, workflow: set.briefOf?.workflow };
  if (state.inBrief === (where === "brief")) {
    io.say(`${id} runs ${where === "brief" ? "in the Brief" : "only when asked"} already. Nothing was changed.`);
    return 0;
  }
  const saved = await saveDraft(files, { rule: state.rule, labels: next });
  if (!saved.ok) throw new Stop(`${saved.why} Nothing was written.`);
  io.say(where === "asked" ? `${id} runs only when asked now. The Brief leaves it out.` : `${id} runs in the Brief now, on each new issue.${state.state === "signed" ? " It is signed, so it files and suggests there as its lines say." : ""}`);
  await put(io, flags, id, saved.files, `rules/${id}: runs ${where === "brief" ? "in the Brief" : "only when asked"}`, at);
  return 0;
}

const DOES = {
  accept: "accept it",
  undo: "send it back to a draft",
  delete: "delete it",
  off: "turn it off",
  on: "turn it on",
  reopen: "reopen its file line",
} as const;

export async function yes(io: Io, flags: Flags, kind: keyof typeof DOES, id: string): Promise<number> {
  const { files, at, set, owner } = await owned(io);
  const state = ruleOf(set, id);
  const ask: Ask = kind === "accept" || kind === "undo" || kind === "delete" ? { kind, rule: id, words: state.words } : { kind, rule: id };
  const give = (name?: string) => giveYes(files, ask, { by: owner, at: localTime(io.now()), ...(name === undefined ? {} : { typed: name }) });
  // Said before the owner types anything, so no one types a yes that cannot count.
  const could = await give();
  if (!could.ok) throw new Stop(could.why);
  if (kind === "accept") {
    io.say(`${id} asks: ${state.rule.question}`);
    for (const o of state.rule.options) io.say(`  ${o.id}: ${o.sentence}`);
    // Accepting the words it was signed in opens its lines again.
    const opens = (await readRuleset(Object.fromEntries(Object.entries({ ...files, ...could.files }).filter((e): e is [string, string] => e[1] !== null)))).rules.find((r) => r.id === id)?.lines ?? [];
    const again = (l: SignedLine) => `${l.answer === undefined ? "" : `on ${l.answer} `}it suggests at ${l.call}${l.file === null ? "" : l.answer === "no" ? `, and does nothing, without asking, at ${l.file}` : `, and files by itself at ${l.file}`}`;
    if (opens.length) io.say(`You signed its lines in these words before, so they open again: ${opens.map(again).join("; ")}.`);
    else io.say(state.rule.floor === "skip" ? "Once you accept it, it adds nothing until you sign its lines." : "Once you accept it, it asks you, every time, until you sign its lines.");
  }
  if (kind === "delete") io.say(`rules/${id} and everything in it goes${state.lines.length ? ", with the lines you signed" : ""}. Your yes and this stay on record.`);
  if (kind === "undo") io.say(`${id} stops running until you accept it again.`);
  if (kind === "reopen") io.say(`${id} files by itself again, at ${fileLineOf(state)?.file} and above.`);
  const done = await give(await typed(io, id, DOES[kind]));
  if (!done.ok) throw new Stop(done.why);
  await put(io, flags, id, done.files, done.message, at);
  return 0;
}

/** Of a Flag's models, the one to propose: the most sides with a file line, then with any line, then the most cases above them. */
function pickForFlag(run: RaceRun): string | undefined {
  const score = (m: RaceRun["models"][number]) => {
    const lines = m.sides ? [m.sides.yes.line, m.sides.no.line].filter((l) => l !== null) : [];
    return [lines.filter((l) => l.file !== null).length, lines.length, lines.reduce((n, l) => n + (l.evidence.aboveFile ?? l.evidence.aboveCall).cases, 0)] as const;
  };
  return run.models
    .filter((m) => score(m)[1] > 0)
    .sort((a, b) => score(b)[0] - score(a)[0] || score(b)[1] - score(a)[1] || score(b)[2] - score(a)[2])[0]?.id;
}

/**
 * What a yes to this race would sign: the model the owner named, or the one the race speaks for, and each line it drew. Null where it drew
 * none. The command signs by this, and the terminal app's Sign screen shows it, so the two never say different lines.
 */
export function offerOf(run: RaceRun, { model: named, side }: { readonly model?: string | undefined; readonly side?: string | undefined } = {}): ({ readonly model: string } & Extract<ReturnType<typeof linesToSign>, { lines: unknown }>) | { readonly why: string } | null {
  const flag = run.form === "flag";
  const proposed = run.models.flatMap((m) => (m.line === null ? [] : [{ id: m.id, lines: { ...m.line, aboveCall: m.line.evidence.aboveCall, aboveFile: m.line.evidence.aboveFile, heldCall: { cases: 0, right: 0 }, heldFile: null } }]));
  const model = named ?? (flag ? pickForFlag(run) : pickModel(proposed)?.id);
  if (model === undefined) return null;
  const raced = run.models.find((m) => m.id === model);
  // With no side named, every side the race drew a line for, and the screen says which are left out.
  const sides: readonly Answer[] = !flag ? [] : side === "yes" || side === "no" ? [side] : side === "both" ? ["yes", "no"] : (["yes", "no"] as const).filter((s) => raced?.sides?.[s].line);
  const got = linesToSign(run, model, sides);
  return "why" in got ? got : { model, ...got };
}

/** One side of a Flag, as the owner reads it before they sign: what its lines do and what they were measured on, or that it is left out, and why. */
function saySide(io: Io, run: RaceRun, model: string, answer: Answer, line: { readonly call: number; readonly file: number | null; readonly evidence: SignedLine["evidence"] } | undefined): void {
  const side = run.models.find((m) => m.id === model)?.sides?.[answer];
  if (line === undefined) {
    io.say(`  On ${answer}: not signed, so it asks you every time.${side?.why ? ` ${side.why}` : ""}`);
    return;
  }
  const { aboveCall, aboveFile, cases, rightRate } = line.evidence;
  io.say(`  On ${answer}: it answered ${answer} to ${cases}, and was right on ${side?.right}: ${percent(rightRate)}.`);
  io.say(`    At ${line.call} and above it suggests ${answer}, and you say so. There it was right ${aboveCall.right} of ${aboveCall.cases}.`);
  if (line.file === null) io.say(answer === "yes" ? "    It files nothing by itself." : "    It never takes a no without asking you.");
  else if (answer === "yes") io.say(`    At ${line.file} and above it files by itself, and you can undo it. There it was right ${aboveFile?.right} of ${aboveFile?.cases}.`);
  else {
    const missed = missedYesesOf(run, model);
    io.say(`    At ${line.file} and above it does nothing, and does not ask you. There it was right ${aboveFile?.right} of ${aboveFile?.cases}.`);
    io.say(missed.length ? `    ${missed.length} real ${missed.length === 1 ? "yes" : "yeses"} would have gone past there: ${missed.slice(0, 10).join(", ")}${missed.length > 10 ? `, and ${missed.length - 10} more` : ""}.` : "    No real yes would have gone past there.");
  }
  io.say("    Below that, it asks you.");
}

export async function sign(io: Io, flags: Flags, id: string): Promise<number> {
  const { files, at, set, owner } = await owned(io);
  const state = ruleOf(set, id);
  const found = latestRun(io, id, flags.race);
  if (found === null) throw new Stop(`${id} has not been raced. Race it first: lines race ${id} --cases <file> --models <id>.`);
  const { run, path } = found;
  const flag = run.form === "flag";
  if (flags.side !== undefined && !flag) throw new Stop(`${id} has one pair of lines, and no sides. Leave out --side.`);
  if (flags.side !== undefined && !["yes", "no", "both"].includes(flags.side)) throw new Stop("--side is yes, no, or both.");
  const got = offerOf(run, flags);
  if (got === null) {
    for (const m of run.models) io.say(`${m.id}: ${m.sides ? `${m.sides.yes.why} ${m.sides.no.why}` : m.why}`);
    throw new Stop(`${path} proposes no lines for ${id}, so there are none to sign. It keeps asking.`);
  }
  if ("why" in got) throw new Stop(got.why);
  const { model } = got;
  const raced = run.models.find((m) => m.id === model);
  const line = got.lines[0] as (typeof got.lines)[number];
  const give = (name: string) => giveYes(files, { kind: "sign", rule: id, lines: got.lines }, { by: owner, at: localTime(io.now()), typed: name });
  const could = await give(id);
  if (!could.ok) throw new Stop(could.why);

  io.say(`${id}, by ${model}, from ${path}.`);
  if (flag) for (const answer of ["yes", "no"] as const) saySide(io, run, model, answer, got.lines.find((l) => l.answer === answer));
  else {
    const { aboveCall, aboveFile, cases } = line.evidence;
    io.say(`  Right ${raced?.right} of ${cases}: ${percent(line.evidence.rightRate)}.`);
    io.say(`  At ${line.call} and above it suggests its pick, and you say yes. There it was right ${aboveCall.right} of ${aboveCall.cases}.`);
    io.say(line.file === null ? "  It files nothing by itself." : `  At ${line.file} and above it files by itself, and you can undo it. There it was right ${aboveFile?.right} of ${aboveFile?.cases}.`);
    io.say("  Below that, it asks you.");
  }
  if (model === MOCK_MODEL.id) io.say("  This is the mock: no model was asked. Never sign it for a Brief you use.");
  else if (run.from === "made-up") io.say("  Its cases were made up, so it says nothing of your own.");
  if (!line.zeroDataRetention) io.say(`  ${model} keeps what it is sent. Every issue it reads stays with whoever runs it.`);
  if (state.off) io.say(`  ${id} is off, so nothing runs it until you turn it on.`);
  const done = await give(await typed(io, id, "sign these lines"));
  if (!done.ok) throw new Stop(done.why);
  await put(io, flags, id, done.files, done.message, at);
  return 0;
}

/**
 * The owner lets a model that keeps what it is sent race this rule, on cases marked public or made up. It runs nothing and
 * signs nothing: it is kept in rules/<id>/exceptions.json, and a race reads it there. The orchestrator's call
 * dec17-f1-exception, Dec 17. The web press comes later.
 */
export async function except(io: Io, flags: Flags, id: string): Promise<number> {
  const { files, at, set, owner } = await owned(io);
  const state = ruleOf(set, id);
  const wanted = flags.model?.trim();
  if (!wanted) throw new Stop(`Say which model: lines except ${id} --model <id>. lines models says which keep what they are sent.`);
  const list = io.env.LINES_DECISION_MODEL === "mock" ? [MOCK_MODEL] : await modelList(io);
  const model = list.find((m) => m.id === wanted);
  if (!model) throw new Stop(`The gateway lists no decision model ${wanted}. lines models says what it does.`);
  const give = (name: string) => giveException(files, { rule: id, model: model.id, keeps: model.zeroDataRetention === "none" }, { by: owner, at: localTime(io.now()), typed: name });
  // Said before the owner types anything, so no one types an exception that cannot be made.
  const could = await give(id);
  if (!could.ok) throw new Stop(could.why);
  io.say(`${model.id} keeps what it is sent. Every case a race sends it stays with whoever runs it.`);
  io.say(`With this exception, a race of ${id} may send it cases marked public or made up. Never private ones: a race on private cases still refuses it.`);
  io.say(`It signs nothing. A line it proposes is yours to sign, as any other: lines sign ${id}.`);
  if (state.state === "draft") io.say(`${id} is a draft, so nothing races it until you accept it.`);
  const done = await give(await typed(io, id, `let ${model.id} race it`));
  if (!done.ok) throw new Stop(done.why);
  await put(io, flags, id, done.files, done.message, at);
  return 0;
}

export async function brief(io: Io, flags: Flags): Promise<number> {
  const repo = diskRepo(io.root);
  const { files, at } = await repo.read();
  const list = await briefListOf(files);
  if (!list.ok) throw new Stop(`${list.why} Nothing was written. Mend that file, or put it back as it was, and run lines brief again.`);
  const ids = `${list.runs.join(", ") || "no rule yet"}${list.asked.length ? `. Only when asked: ${list.asked.join(", ")}` : ""}`;
  if (list.current) {
    io.say(`The Brief's list is current. It runs: ${ids}.`);
    return 0;
  }
  if (flags.check) {
    io.say("The Brief's list is stale. Run lines brief.");
    return 1;
  }
  await repo.write({ files: { [GENERATED]: list.source }, message: "The Brief's list of rules" }, at);
  io.say(`The Brief's list is written. It runs: ${ids}.`);
  return 0;
}
