import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

import { jobFromRule, loadLines, TicketStore } from "@eve-lines/lane";
import { GENERATED } from "@eve-lines/rules";
import { parseLines, parseRule, parseYeses } from "@eve-lines/shapes";

import { runCli } from "../src/cli.ts";

const temps: string[] = [];
after(() => temps.forEach((t) => rmSync(t, { recursive: true, force: true, maxRetries: 5 })));

const SECRET = "a-persons-own-words";
const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;
const rule = (id: string, more: object = {}) => ({
  kind: "lines-rule",
  version: 1,
  id,
  question: `Made up: what is ${id}?`,
  options: [
    { id: "big", sentence: "It is big." },
    { id: "small", sentence: "It is small." },
  ],
  wayOut: null,
  floor: "ask",
  undo: true,
  outsideEffect: false,
  askOnly: [],
  draftedBy: "made-up-person",
  acceptedBy: null,
  acceptedAt: null,
  ...more,
});

/** A copy of Lines in a folder of its own, and a person at its keyboard. */
function copy(files: Record<string, string> = {}) {
  const root = mkdtempSync(join(tmpdir(), "lines-cli-"));
  temps.push(root);
  const put = (path: string, text: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  const start: Record<string, string> = {
    "config/owner.json": json({ github: null }),
    "rules/lists.json": json({ kind: "lines-lists", version: 1, about: "Made up.", projects: ["shop"], workflows: ["new-issues"], types: ["label", "route", "flag"] }),
    "rules/brief.json": json({ kind: "lines-brief", version: 1, project: "shop", workflow: "new-issues" }),
    [GENERATED]: "stale\n",
    ...files,
  };
  for (const [path, text] of Object.entries(start)) put(path, text);
  let minute = 0;
  const read = (path: string) => readFileSync(join(root, path), "utf8");
  return {
    root,
    put,
    read,
    /** Runs a command, with what the person types at each question. Returns its exit code and all it said. */
    async lines(command: string, typed: (string | null)[] = [], more: { env?: Record<string, string>; send?: typeof fetch; person?: boolean } = {}) {
      const said: string[] = [];
      const asked: string[] = [];
      const left = [...typed];
      const code = await runCli(command.split(" ").filter(Boolean), {
        root,
        env: { LINES_DECISION_MODEL: "mock", ...more.env },
        person: more.person ?? true,
        say: (line) => said.push(line),
        ask: async (question) => (asked.push(question), left.shift() ?? null),
        now: () => new Date(Date.UTC(2026, 11, 10, 20, minute++)),
        ...(more.send ? { send: more.send } : {}),
      });
      return { code, said: said.join("\n"), asked };
    },
  };
}
const owned = (files: Record<string, string> = {}) => copy({ "config/owner.json": json({ github: "made-up-owner" }), ...files });
const draft = (id: string, more: object = {}) => ({ [`rules/${id}/rule.json`]: json(rule(id, more)), [`rules/${id}/labels.json`]: json({ kind: "lines-rule-labels", version: 1, project: "shop", workflow: "new-issues", type: "label", tags: [] }) });
const made = (n: number, from = "made-up") => json({ kind: "lines-cases", from, cases: Array.from({ length: n }, (_, i) => ({ id: `made-up#${i}`, title: i % 10 === 9 ? "Who knows" : `It is ${i % 2 ? "big" : "small"}`, body: SECRET, picks: { size: i % 10 === 9 ? "small" : i % 2 ? "big" : "small" } })) });

test("a stranger's whole path: it is theirs, a rule written, accepted, raced, signed, off and on, and taken out", async () => {
  const c = copy();
  let r = await c.lines("accept size", ["size"]);
  assert.equal(r.code, 1);
  assert.match(r.said, /lines init first/);

  r = await c.lines("init", ["@Made-Up-Owner"]);
  assert.equal(r.code, 0, r.said);
  assert.equal(JSON.parse(c.read("config/owner.json")).github, "Made-Up-Owner");
  assert.match(c.read(GENERATED), /rulesOwner: string \| null = "Made-Up-Owner"/);

  r = await c.lines("new size", ["", "", "How big is it?", "big: It is big.", "not an option", "small: It is small.", "", "", "yes", "label"]);
  assert.equal(r.code, 0, r.said);
  const written = parseRule(JSON.parse(c.read("rules/size/rule.json")));
  assert.deepEqual([written.acceptedBy, written.options.map((o) => o.id), written.undo], [null, ["big", "small"], true]);

  r = await c.lines("accept size", ["size"]);
  assert.equal(r.code, 0, r.said);
  assert.match(r.said, /big: It is big\./, "it shows the words before it asks");
  assert.equal(parseRule(JSON.parse(c.read("rules/size/rule.json"))).acceptedBy, "Made-Up-Owner");
  assert.match(c.read(GENERATED), /rules\/size\/rule\.json/);

  c.put("cases/mine.json", made(300));
  r = await c.lines("cases mine");
  assert.match(r.said, /size: 300 \(big \d+, small \d+\)/);
  r = await c.lines("race size --cases mine --models x/y");
  assert.equal(r.code, 0, r.said);
  assert.match(r.said, /Nothing was called/);
  assert.equal(existsSync(join(c.root, "cases/race")), false);
  r = await c.lines("race size --cases mine --go --cap 0");
  assert.equal(r.code, 0, r.said);
  assert.match(r.said, /To sign: lines sign size/);
  // Each model says how long its calls took, read from the race's own rows.
  assert.match(r.said, /A call took \d+\.\d s at the middle, and \d+\.\d s in all\./);

  r = await c.lines("sign size", ["size"]);
  assert.equal(r.code, 0, r.said);
  const [line] = parseLines(JSON.parse(c.read("rules/size/lines.json"))).lines;
  assert.equal(line?.signedBy, "Made-Up-Owner");
  assert.ok(line?.file !== null);
  assert.match(c.read(GENERATED), /"signedBy":"Made-Up-Owner"/);
  assert.match((await c.lines("status")).said, /size  signed for mock\/decision-1/);

  for (const kind of ["off", "on", "reopen", "undo", "accept"]) assert.equal((await c.lines(`${kind} size`, ["size"])).code, 0, kind);
  assert.match((await c.lines("status")).said, /size  signed/, "the same words, so the same signed lines");
  r = await c.lines("delete size", ["size"]);
  assert.equal(r.code, 0, r.said);
  assert.equal(existsSync(join(c.root, "rules/size")), false);
  assert.deepEqual(parseYeses(JSON.parse(c.read("rules/yeses.json"))).yeses.map((y) => y.kind), ["accept", "sign", "off", "on", "reopen", "undo", "accept", "delete"]);
  assert.equal((await c.lines("brief --check")).code, 0, "every yes left the Brief's list current");
});

test("nothing is done until the owner types the rule's name, and no flag skips it", async () => {
  const c = owned(draft("size"));
  const before = c.read("rules/size/rule.json");
  for (const typed of [[], [null], [""], ["yes"], ["y"], ["siz"]]) {
    const r = await c.lines("accept size", typed);
    assert.equal(r.code, 1);
    assert.match(r.said, /Nothing was done/);
  }
  for (const flag of ["--yes", "--force", "-y"]) assert.equal((await c.lines(`accept size ${flag}`, [])).code, 1);
  assert.equal(c.read("rules/size/rule.json"), before);
  assert.equal(existsSync(join(c.root, "rules/yeses.json")), false);
  // A yes that cannot count is said before anything is typed.
  const r = await c.lines("off size", ["size"]);
  assert.match(r.said, /nothing to turn off/);
  assert.deepEqual(r.asked, []);
});

test("nothing piped in gives a yes: it takes a person at a keyboard", async () => {
  const c = owned(draft("size"));
  const r = await c.lines("accept size", ["size"], { person: false });
  assert.equal(r.code, 1);
  assert.match(r.said, /yours to type/);
  assert.deepEqual(r.asked, []);
  assert.equal(parseRule(JSON.parse(c.read("rules/size/rule.json"))).acceptedBy, null);
  assert.equal((await c.lines("status", [], { person: false })).code, 0, "and everything else runs anywhere");
  // The command itself, as an agent or a script would run it.
  const bin = fileURLToPath(new URL("../src/bin.ts", import.meta.url));
  const { LINES_SPIKE: _s, ...env } = process.env;
  const piped = spawnSync(process.execPath, [bin, "undo", "type"], { encoding: "utf8", input: "type\n", env });
  assert.equal(piped.status, 1);
});

test("lines brief never says written when it left a rule out: it names the file it cannot read, and writes nothing", async () => {
  const c = owned(draft("size"));
  assert.equal((await c.lines("accept size", ["size"])).code, 0);
  const list = c.read(GENERATED);
  c.put("rules/size/rule.json", `<<<<<<< HEAD\n${c.read("rules/size/rule.json")}`);
  for (const command of ["brief", "brief --check"]) {
    const r = await c.lines(command);
    assert.equal(r.code, 1, command);
    assert.match(r.said, /rules\/size\/rule\.json: It cannot be read/);
    assert.match(r.said, /Nothing was written/);
    assert.doesNotMatch(r.said, /The Brief's list is/);
  }
  assert.equal(c.read(GENERATED), list);
});

test("a yes is refused when the rule changed while the owner was reading it", async () => {
  const c = owned(draft("size"));
  const said: string[] = [];
  const code = await runCli(["accept", "size"], {
    root: c.root,
    env: {},
    person: true,
    say: (line) => said.push(line),
    ask: async () => (c.put("rules/size/rule.json", json(rule("size", { question: "Made up: something else?" }))), "size"),
    now: () => new Date(),
  });
  assert.equal(code, 1);
  assert.match(said.join("\n"), /changed since you looked/);
  assert.equal(parseRule(JSON.parse(c.read("rules/size/rule.json"))).acceptedBy, null);
});

test("sign refuses lines that changed since the race: the rule's words, the model, or a line", async () => {
  const c = owned(draft("size"));
  await c.lines("accept size", ["size"]);
  assert.match((await c.lines("sign size", ["size"])).said, /has not been raced/);
  c.put("cases/mine.json", made(300));
  await c.lines("race size --cases mine --go --cap 1");
  const [name] = readdirSync(join(c.root, "cases/race")).filter((f) => f.endsWith(".json"));
  const path = `cases/race/${name}`;
  const run = c.read(path);

  for (const [from, to] of [[/"call": 0\.\d+/, '"call": 0.5'], [/"p": 0\.55/, '"p": 0.99']] as const) {
    c.put(path, run.replace(from, to));
    const r = await c.lines("sign size", ["size"]);
    assert.equal(r.code, 1, String(from));
    assert.match(r.said, /changed since the race/);
  }
  c.put(path, run);
  // Another rule's race, newer, is never taken for this one's.
  c.put("cases/race/other.json", run.replace('"rule": "size"', '"rule": "other"').replace(/"ranAt": "[^"]+"/, '"ranAt": "2027-01-01T00:00:00.000Z"'));
  assert.match((await c.lines("sign size --race other.json", ["size"])).said, /is not a race of size/);
  assert.match((await c.lines("sign size --model other/model", ["size"])).said, /was not in that race/);
  const before = c.read("rules/size/rule.json");
  c.put("rules/size/rule.json", before.replace("It is big.", "It is very big."));
  assert.match((await c.lines("status")).said, /size  a draft: its words changed since you accepted it/);
  let r = await c.lines("sign size", ["size"]);
  assert.match(r.said, /is a draft/);
  await c.lines("accept size", ["size"]);
  r = await c.lines("sign size", ["size"]);
  assert.match(r.said, /changed after these lines were measured/);
  assert.deepEqual(r.asked, [], "said before anything is typed");
  c.put("rules/size/rule.json", before);
  await c.lines("accept size", ["size"]);
  assert.equal(existsSync(join(c.root, "rules/size/lines.json")), false);
  assert.equal((await c.lines("sign size", ["size"])).code, 0);
});

test("a race needs an accepted rule, cases, models, a cap, and a key, and calls nothing without each", async () => {
  const c = owned(draft("size"));
  c.put("cases/mine.json", made(300));
  const calls: string[] = [];
  const send: typeof fetch = async (input) => (calls.push(String(input)), Response.json({ data: [{ id: "a/cheap", type: "evaluation", pricing: { input: "0.0000001" }, zdr: "all", no_training: "all" }, { id: "a/keeper", type: "evaluation", pricing: { input: "0.0000001" }, zdr: "none", no_training: "all" }, { id: "a/trainer", type: "evaluation", pricing: { input: "0.0000001" }, zdr: "all", no_training: "none" }, { id: "a/unsaid", type: "evaluation", pricing: { input: "0.0000001" }, zdr: "all" }] }));
  const live = { env: { LINES_DECISION_MODEL: "" }, send };
  assert.match((await c.lines("race size --cases mine --models a/cheap --go --cap 1", [], live)).said, /is a draft/);
  await c.lines("accept size", ["size"]);
  const say = async (rest: string) => (await c.lines(`race size ${rest}`, [], live)).said;
  assert.match(await say(""), /Say which cases/);
  assert.match(await say("--cases nope --models a/cheap"), /no file nope/);
  assert.match(await say("--cases mine"), /Say which models/);
  assert.match(await say("--cases mine --models a/nope"), /lists no decision model a\/nope/);
  assert.match(await say("--cases mine --models a/keeper"), /keeps what it is sent/);
  assert.match(await say("--cases mine --models a/cheap"), /About 0\.\d+ cents in all\.\nNothing was called/);
  // One that cannot promise not to train is dropped, in words, and the rest is planned; alone, nothing is.
  const both = await say("--cases mine --models a/cheap,a/trainer");
  assert.match(both, /\n {2}a\/trainer can't race: Lines asks every model not to train on what it is sent, and the Gateway lists no provider for a\/trainer that agrees\. Pick another model\.\n/);
  assert.doesNotMatch(both, /a\/trainer: \d+ calls/);
  assert.match(both, /a\/cheap: 300 calls/);
  assert.match(await say("--cases mine --models a/trainer"), /a\/trainer can't race.*Nothing was called\./);
  // A list that does not say goes on, as the workbench's stand-in Gateway's does.
  const unsaid = await say("--cases mine --models a/unsaid");
  assert.match(unsaid, /a\/unsaid: 300 calls/);
  assert.doesNotMatch(unsaid, /can't race/);
  assert.match(await say("--cases mine --models a/cheap --go"), /Set a cap/);
  assert.match(await say("--cases mine --models a/cheap --go --cap lots"), /Set a cap/);
  assert.match(await say("--cases mine --models a/cheap --go --cap 1"), /AI_GATEWAY_API_KEY first/);
  assert.match((await c.lines("race size --cases mine --models a/cheap --go --cap 0.000001", [], { ...live, env: { LINES_DECISION_MODEL: "", AI_GATEWAY_API_KEY: "made-up" } })).said, /Nothing was called/);
  assert.ok(calls.length > 0 && calls.every((u) => u === "https://ai-gateway.vercel.sh/v1/models"), "only the public list was read");
  assert.equal(existsSync(join(c.root, "cases/race")) && readdirSync(join(c.root, "cases/race")).length > 0, false);
});

test("an exception: only the owner's typed press, only for a model that keeps, and private cases still refuse it", async () => {
  const c = owned(draft("size"));
  await c.lines("accept size", ["size"]);
  c.put("cases/mine.json", made(300));
  c.put("cases/theirs.json", made(300, "private"));
  const send: typeof fetch = async () => Response.json({ data: [{ id: "a/cheap", type: "evaluation", pricing: { input: "0.0000001" }, zdr: "all", no_training: "all" }, { id: "a/keeper", type: "evaluation", pricing: { input: "0.0000001" }, zdr: "none", no_training: "all" }, { id: "a/trainer", type: "evaluation", pricing: { input: "0.0000001" }, zdr: "all", no_training: "none" }, { id: "a/unsaid", type: "evaluation", pricing: { input: "0.0000001" }, zdr: "all" }] });
  const live = { env: { LINES_DECISION_MODEL: "" }, send };
  const file = join(c.root, "rules/size/exceptions.json");
  const race = async (cases: string) => (await c.lines(`race size --cases ${cases} --models a/keeper`, [], live)).said;

  assert.match(await race("mine"), /keeps what it is sent\. It runs only by an exception you make for this rule[^\n]*lines except <rule> --model a\/keeper/);
  // Planted: an exception written by hand, by someone else, lets nothing race.
  c.put("rules/size/exceptions.json", json({ kind: "lines-exceptions", version: 1, rule: "size", about: "Made up.", exceptions: [{ model: "a/keeper", by: "someone-else", at: "2026-12-10T12:00:00-08:00" }] }));
  assert.match(await race("mine"), /keeps what it is sent/);
  rmSync(file);

  const press = (model: string, typed: (string | null)[], more: { person?: boolean } = {}) => c.lines(`except size --model ${model}`, typed, { ...live, ...more });
  let r = await c.lines("except size", ["size"], live);
  assert.match(r.said, /Say which model/);
  r = await press("a/cheap", ["size"]);
  assert.equal(r.code, 1);
  assert.match(r.said, /keeps nothing it is sent, so it needs no exception/);
  assert.match((await press("a/nope", ["size"])).said, /lists no decision model a\/nope/);
  r = await press("a/keeper", ["size"], { person: false });
  assert.match(r.said, /nothing piped in gives one/);
  for (const typed of [[], [null], ["yes"], ["siz"]]) assert.equal((await press("a/keeper", typed)).code, 1);
  assert.equal(existsSync(file), false, "nothing was written without the owner's typed name");

  r = await press("a/keeper", ["size"]);
  assert.equal(r.code, 0, r.said);
  assert.match(r.said, /a\/keeper keeps what it is sent\./, "it says so plainly, before the name is typed");
  assert.match(r.said, /Never private ones/);
  assert.match(r.said, /It signs nothing/);
  const kept = JSON.parse(c.read("rules/size/exceptions.json")).exceptions;
  assert.deepEqual(kept.map((e: { model: string; by: string }) => [e.model, e.by]), [["a/keeper", "made-up-owner"]]);
  assert.match(kept[0].at, /^2026-12-1\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$/);
  assert.equal(existsSync(join(c.root, "rules/size/lines.json")), false, "no line was made");
  assert.match((await press("a/keeper", ["size"])).said, /has an exception for a\/keeper already/);

  assert.match(await race("mine"), /About 0\.\d+ cents in all\.\nNothing was called/);
  assert.match(await race("theirs"), /may read only public or made-up cases, and these are private/);
});

test("cases: a repo's closed issues, and the owner's taps, each kept in cases/, and never a word of one said", async () => {
  const c = owned(draft("size"));
  const send: typeof fetch = async (input, init) => {
    const url = new URL(new Request(input, init).url);
    if (url.pathname === "/repos/made-up/shop") return Response.json({ private: true });
    if (url.pathname === "/repos/made-up/shop/issues/7") return Response.json({ number: 7, title: SECRET, body: SECRET, labels: [] });
    return Response.json([{ number: 1, title: SECRET, body: SECRET, labels: [{ name: "big" }] }, { number: 2, title: SECRET, body: "", labels: [] }]);
  };
  let r = await c.lines("cases from made-up/shop", [], { send });
  assert.equal(r.code, 0, r.said);
  assert.match(r.said, /cases\/made-up-shop\.json: 2 cases, private\.\n {2}size: 1 \(big 1, small 0\)/);
  assert.ok(!r.said.includes(SECRET));

  assert.match((await c.lines("cases taps")).said, /not tapped a card yet/);
  const store = new TicketStore(join(c.root, "agents/brief/.lines"));
  store.saveCase({ at: "2026-12-10T10:00:00Z", how: "short-list", rule: "size", subject: "made-up/shop#7", label: "small", not: "big", decisionId: "d", modelId: null, by: "x" });
  r = await c.lines("cases taps", [], { send });
  assert.equal(r.code, 0, r.said);
  assert.match(r.said, /size: 1 \(big 0, small 1\)/);
  assert.ok(!r.said.includes(SECRET));
  // A database that cannot be read is said by its error's name alone.
  r = await c.lines("cases taps", [], { env: { DATABASE_URL: ["postgres://someone", "a-password@127.0.0.1:1/none"].join(":") } });
  assert.equal(r.code, 1);
  assert.ok(!r.said.includes("a-password"));
  // Another file of someone's in cases/ is passed over.
  c.put("cases/notes.json", "{}");
  c.put("cases/broken.json", SECRET);
  r = await c.lines("cases");
  assert.equal(r.code, 0);
  assert.match(r.said, /made-up-shop\.json[\s\S]*taps\.json/);
  assert.ok(!r.said.includes(SECRET));
});

test("a copy that was someone else's: their rules are drafts, and their lines never open, until the owner's own yes", async () => {
  const accepted = { acceptedBy: "someone-else", acceptedAt: "2026-12-01T10:00:00-06:00" };
  const c = copy({ "config/owner.json": json({ github: "someone-else" }), ...draft("size", accepted) });
  assert.equal((await c.lines("init --owner made-up-owner", ["no"])).code, 1);
  assert.equal(JSON.parse(c.read("config/owner.json")).github, "someone-else");
  const r = await c.lines("init --owner made-up-owner", ["made-up-owner"]);
  assert.equal(r.code, 0);
  assert.match(r.said, /1 rules someone else accepted: size/);
  assert.match((await c.lines("status")).said, /size  a draft: someone-else accepted it, and you have not/);
  c.put("cases/mine.json", made(300));
  assert.match((await c.lines("race size --cases mine")).said, /is a draft/, "a rule someone else accepted is not raced");
  assert.doesNotMatch(c.read(GENERATED), /rules\/size/);
  assert.equal((await c.lines("accept size", ["size"])).code, 0);
  assert.match((await c.lines("status")).said, /size  accepted/);
  for (const bad of ["", "not a handle", "-x"]) assert.equal((await copy().lines("init", [bad])).code, 1, bad);
});

/** Cases the mock answers as told: it says yes, no, or a level where the word stands alone, and guesses the first where none does. */
const told = (rule: string, groups: readonly (readonly [n: number, title: string, truth: string])[]) =>
  json({ kind: "lines-cases", from: "made-up", cases: groups.flatMap(([n, title, truth], g) => Array.from({ length: n }, (_, i) => ({ id: `made-up/repo#${g}${i}`, title, body: SECRET, picks: { [rule]: truth } }))) });

test("a Flag's whole path: written, kept for when asked, accepted, raced, signed on both sides, then one, off, on, undone, deleted", async () => {
  const c = owned(draft("size"));
  let r = await c.lines("new is-bug", ["flag", "asked", "Is it a bug?", "Something is broken.", "Nothing is broken.", "yes", "label"]);
  assert.equal(r.code, 0, r.said);
  assert.ok(!r.asked.some((q) => /none of the others fits/.test(q)), "a Flag has no way out, so it is not asked for one");
  const written = parseRule(JSON.parse(c.read("rules/is-bug/rule.json")));
  assert.deepEqual([written.form, written.options.map((o) => o.id), JSON.parse(c.read("rules/is-bug/labels.json")).runs], ["flag", ["yes", "no"], "asked"]);
  await c.lines("accept is-bug", ["is-bug"]);
  assert.match((await c.lines("status")).said, /The Brief runs: no rule yet\.\nOnly when asked: is-bug\./);

  // 40 cases say nothing the mock knows, so it guesses yes, wrongly. Five real yeses it is sure are no.
  c.put("cases/mine.json", told("is-bug", [[150, "I say yes", "yes"], [300, "I say no", "no"], [5, "a no from me", "yes"], [40, "who can tell", "no"]]));
  r = await c.lines("race is-bug --cases mine --go --cap 1");
  assert.match(r.said, /is-bug, on 495 cases from cases\/mine\.json: yes 155, no 340\./);
  assert.match(r.said, /On yes: right 150 of 190.*It would suggest at 0\.\d+, and file at 0\.\d+\./);
  assert.match(r.said, /On no: right 300 of 305.*and do nothing, without asking, at 0\.\d+\./);
  assert.match(r.said, /A sure no would have let 5 real yeses past\.\n/);
  assert.match(r.said, /To sign: lines sign is-bug/);
  assert.ok(!r.said.includes(SECRET));

  r = await c.lines("sign is-bug", ["is-bug"]);
  assert.equal(r.code, 0, r.said);
  assert.match(r.said, /On yes: it answered yes to 190, and was right on 150/);
  assert.match(r.said, /it does nothing, and does not ask you\. There it was right 300 of 305\.\n {4}5 real yeses would have gone past there: made-up\/repo#20, /);
  assert.deepEqual(r.asked, ["Type is-bug to sign these lines:"], "one typing signs what the screen shows");
  const lines = parseLines(JSON.parse(c.read("rules/is-bug/lines.json"))).lines;
  assert.deepEqual(lines.map((l) => [l.answer, l.evidence.askedAs]), [["yes", "boolean"], ["no", "boolean"]]);
  // What the list now carries opens in the lane, by side, for the ask tool, and stays out of the Brief.
  const list = /export const briefLines = (\{[\s\S]*\}) as const;/.exec(c.read(GENERATED))?.[1] as string;
  const open = loadLines(new Function(`return ${list}`)(), [jobFromRule(JSON.parse(c.read("rules/is-bug/rule.json")))], { signedBy: "made-up-owner" });
  assert.deepEqual([open.closed, open.flags.get("is-bug")?.yes?.call, open.flags.get("is-bug")?.no?.call], [[], lines[0]?.call, lines[1]?.call]);
  assert.match(c.read(GENERATED), /briefRules: readonly string\[\] = \[\]/);
  assert.match((await c.lines("status")).said, /is-bug  signed for mock\/decision-1: on yes it suggests at 0\.\d+, and files at 0\.\d+; on no it suggests at 0\.\d+, and does nothing, without asking, at 0\.\d+/);

  r = await c.lines("sign is-bug --side yes", ["is-bug"]);
  assert.equal(r.code, 0, r.said);
  assert.match(r.said, /On no: not signed, so it asks you every time/);
  assert.match((await c.lines("status")).said, /on no it asks/);
  for (const [kind, says] of [["off", /Written/], ["on", /Written/], ["reopen", /files by itself again, at 0\./], ["undo", /stops running/], ["accept", /they open again: on yes it suggests at/], ["delete", /with the lines you signed/]] as const) {
    r = await c.lines(`${kind} is-bug`, ["is-bug"]);
    assert.equal(r.code, 0, `${kind}: ${r.said}`);
    assert.match(r.said, says, kind);
  }
  assert.equal((await c.lines("brief --check")).code, 0);
});

test("a side with too few cases is said, and left out of what is signed, unless it is asked for by name", async () => {
  const c = owned(draft("size"));
  await c.lines("new is-bug", ["flag", "asked", "Is it a bug?", "Broken.", "Not broken.", "yes", "label"]);
  await c.lines("accept is-bug", ["is-bug"]);
  c.put("cases/mine.json", told("is-bug", [[150, "I say yes", "yes"], [12, "I say no", "no"]]));
  const raced = (await c.lines("race is-bug --cases mine --go --cap 1")).said;
  assert.match(raced, /On no: right 12 of 12.*No lines: It answered no to 12 cases and was right on 12\. A line needs about 23 more cases it answers no/);
  assert.match((await c.lines("sign is-bug --side both", ["is-bug"])).said, /proposes no lines for mock\/decision-1 on no/);
  assert.match((await c.lines("sign is-bug --side maybe")).said, /--side is yes, no, or both/);
  const r = await c.lines("sign is-bug", ["is-bug"]);
  assert.equal(r.code, 0, r.said);
  assert.deepEqual(parseLines(JSON.parse(c.read("rules/is-bug/lines.json"))).lines.map((l) => l.answer), ["yes"]);
});

test("a Rate's whole path, with levels named by numbers, and beside the Sort it was raced against, on the very same cases", async () => {
  const levels = [{ id: "3", sentence: "Low." }, { id: "2", sentence: "Mid." }, { id: "1", sentence: "High." }];
  const c = owned(draft("priority", { options: levels }));
  await c.lines("accept priority", ["priority"]);
  c.put("cases/mine.json", told("priority", [[150, "level 3", "3"], [60, "level 1", "1"], [20, "who can tell", "1"]]));
  await c.lines("race priority --cases mine --go --cap 1");

  let r = await c.lines("new urgency", ["rate", "brief", "How urgent?", "3: Low.", "2: Mid.", "1: High.", "", "yes", "label"]);
  assert.equal(r.code, 0, r.said);
  assert.deepEqual(parseRule(JSON.parse(c.read("rules/urgency/rule.json"))).options.map((o) => o.id), ["3", "2", "1"], "in the order they were typed");
  await c.lines("accept urgency", ["urgency"]);
  // GitHub, for the words: one issue is gone.
  let sent = 0;
  const send = (async (_url: string, init: RequestInit) => {
    sent++;
    const numbers = [...String(JSON.parse(String(init.body)).query).matchAll(/number: (\d+)/g)].map((m) => Number(m[1]));
    const title = (n: number) => (String(n).startsWith("0") || n < 150 ? "level 3" : "level 1");
    return Response.json({ data: { repository: { isPrivate: false, ...Object.fromEntries(numbers.map((n) => [`i${n}`, n === 11 ? null : { number: n, title: title(n), body: SECRET }])) } }, errors: numbers.includes(11) ? [{ type: "NOT_FOUND", path: ["repository", "i11"] }] : [] });
  }) as unknown as typeof fetch;
  // The mock's cases above are numbered 00, 01: a real issue's number never starts with 0, so give them real ones.
  const at = readdirSync(join(c.root, "cases/race")).filter((f) => f.startsWith("priority") && f.endsWith(".json"))[0] as string;
  const run = JSON.parse(c.read(`cases/race/${at}`));
  run.rows.forEach((row: { case: string }, i: number) => (row.case = `made-up/repo#${i + 1}`));
  c.put(`cases/race/${at}`, json(run));

  assert.match((await c.lines("race urgency --cases mine --same-as priority")).said, /and not both/);
  assert.match((await c.lines("race urgency --same-as size")).said, /size has not been raced here/);
  assert.match((await c.lines("race urgency --same-as priority", [], { send })).said, /only for someone signed in/);
  r = await c.lines("race urgency --same-as priority --go --cap 1", [], { send, env: { GITHUB_TOKEN: "made-up-token" } });
  assert.equal(r.code, 0, r.said);
  assert.equal(sent, 3, "230 issues in three questions");
  assert.match(r.said, /urgency, on 229 cases from priority's race, cases\/race\/priority-.*: 3 \d+, 2 0, 1 \d+\./, "its levels in order");
  assert.match(r.said, /The right answers are the ones priority's race recorded on 2026-12-10\. Each issue's words were read just now, so some may have been edited since\. 1 of its cases are left out/);
  assert.match(r.said, /Of its wrong ones: 0 one level low, 0 one level high, \d+ two or more/);
  assert.match(r.said, /On the 229 cases both answered, it was right on \d+, and priority was right on \d+\./);
  assert.ok(!r.said.includes(SECRET));
  r = await c.lines("sign urgency", ["urgency"]);
  assert.equal(r.code, 0, r.said);
  assert.match((await c.lines("sign urgency --side yes", ["urgency"])).said, /one pair of lines, and no sides/);
  assert.equal(parseLines(JSON.parse(c.read("rules/urgency/lines.json"))).lines[0]?.evidence.askedAs, "score");
  for (const kind of ["off", "on", "undo", "delete"]) assert.equal((await c.lines(`${kind} urgency`, ["urgency"])).code, 0, kind);
});

test("lines new refuses what is no type, and a Rate of two levels, and writes nothing; a mark never files and asks nothing until signed", async () => {
  const c = owned();
  assert.match((await c.lines("new a", ["choice"])).said, /There is no type choice\. It is a sort, a flag, or a rate\. Nothing was written/);
  assert.match((await c.lines("new a", ["sort", "slack"])).said, /Nothing was written/);
  assert.match((await c.lines("new a", ["rate", "", "How?", "low: L.", "high: H.", "", "yes", "label"])).said, /A Rate has 3 to 7 levels, and this one has 2.*Nothing was written/);
  assert.equal(existsSync(join(c.root, "rules/a")), false);
  assert.equal((await c.lines("new a", ["", "", "Which?", "x: X.", "y: Y.", "", "", "yes", "flag"])).code, 0);
  assert.deepEqual([JSON.parse(c.read("rules/a/labels.json")).type, JSON.parse(c.read("rules/a/rule.json")).floor, Object.hasOwn(JSON.parse(c.read("rules/a/rule.json")), "form")], ["mark", "skip", false], "the old word is taken as mark, and a Sort does not say its type");
});

test("lines runs moves a signed rule out of the Brief and back, and it stays signed", async () => {
  const c = owned(draft("size"));
  await c.lines("accept size", ["size"]);
  c.put("cases/mine.json", made(300));
  await c.lines("race size --cases mine --go --cap 1");
  await c.lines("sign size", ["size"]);
  const yeses = c.read("rules/yeses.json");
  assert.match((await c.lines("runs size brief")).said, /in the Brief already/);
  let r = await c.lines("runs size asked");
  assert.equal(r.code, 0, r.said);
  r = await c.lines("status");
  assert.match(r.said, /size  signed for[\s\S]*The Brief runs: no rule yet\.\nOnly when asked: size\./);
  r = await c.lines("runs size brief");
  assert.match(r.said, /It is signed, so it files and suggests there/);
  assert.match((await c.lines("status")).said, /The Brief runs: size\.\n?$/);
  assert.equal(c.read("rules/yeses.json"), yeses, "where it runs is no yes, and takes none back");
  for (const [command, why] of [["runs size", /Say which rule, and where/], ["runs size slack", /or only when asked/], ["runs nope asked", /There is no rule nope/]] as const) assert.match((await c.lines(command)).said, why);
});

test("--commit puts a yes in git, by name, and nothing else that changed", async () => {
  const c = owned({ ...draft("size"), "mine.txt": "one\n" });
  const git = (...args: string[]) => execFileSync("git", args, { cwd: c.root, encoding: "utf8" }).trim();
  git("init", "-q");
  git("config", "user.name", "Made Up");
  git("config", "user.email", "made-up@example.invalid");
  git("config", "core.autocrlf", "false");
  git("add", "-A");
  git("commit", "-q", "-m", "Start");
  c.put("mine.txt", "two\n");
  git("add", "mine.txt");
  const r = await c.lines("accept size --commit", ["size"]);
  assert.equal(r.code, 0, r.said);
  assert.deepEqual(git("show", "--name-only", "--format=", "HEAD").split("\n").sort(), [GENERATED, "rules/size/rule.json", "rules/yeses.json"].sort());
  assert.equal(git("status", "--porcelain"), "M  mine.txt");
  assert.match(git("log", "-1", "--format=%s"), /^rules\/size: accepted, by made-up-owner at /);
  // What a new rule leans on goes with it, so a push has all it needs: whose copy it is, the lists, and its labels.
  c.put("config/owner.json", json({ github: "made-up-owner", about: "Changed." }));
  await c.lines("new more", ["", "", "How much?", "lots: There is a lot.", "few: There are few.", "", "", "yes", "kind"]);
  await c.lines("new other", ["", "", "What else?", "yes: It is.", "no: It is not.", "", "", "yes", "label"]);
  assert.equal((await c.lines("accept more --commit", ["more"])).code, 0);
  assert.deepEqual(git("show", "--name-only", "--format=", "HEAD").split("\n").sort(), [GENERATED, "config/owner.json", "rules/lists.json", "rules/more/labels.json", "rules/more/rule.json", "rules/yeses.json"].sort());
  assert.match(git("status", "--porcelain"), /rules\/other\//, "another rule's draft waits");
});

test("what a yes will really do is said first: lines that open again, a mock, and made-up cases", async () => {
  const c = owned(draft("size"));
  await c.lines("accept size", ["size"]);
  c.put("cases/mine.json", made(300));
  await c.lines("race size --cases mine --go --cap 1");
  const [name] = readdirSync(join(c.root, "cases/race")).filter((f) => f.endsWith(".json"));
  const run = c.read(`cases/race/${name}`);
  assert.match((await c.lines("sign size", ["size"])).said, /This is the mock: no model was asked/);
  await c.lines("undo size", ["size"]);
  assert.match((await c.lines("accept size", ["size"])).said, /they open again: it suggests at 0\.\d+, and files by itself at/);
  // A real race, older than the mock's, is the one to sign.
  c.put("cases/race/real.json", run.replaceAll("mock/decision-1", "made-up/real").replace(/"ranAt": "[^"]+"/, '"ranAt": "2026-12-10T19:00:00.000Z"').replace(/"measuredAt": "[^"]+"/, '"measuredAt": "2026-12-10T19:00:00.000Z"'));
  const real = (await c.lines("sign size", [])).said;
  assert.match(real, /by made-up\/real, from cases\/race\/real\.json/);
  assert.match(real, /Its cases were made up/);
});

test("setup: a dry run asks nothing and saves nothing; the real one saves each value where it goes, and never says a token", async () => {
  const TOKEN = `github_${"pat_"}${"a1B2".repeat(8)}`;
  const stub = `
    import { appendFileSync } from "node:fs";
    const log = (line) => appendFileSync(new URL("../log.txt", import.meta.url), line + "\\n");
    export const addressOf = (t) => (/^https:/.test(t) ? t : null);
    export const createLink = (a) => "https://slack.example/make?" + a;
    export async function setupSlack({ address, cwd }) { log("slack " + address); return { ok: true, saved: ["SLACK_BOT_TOKEN"] }; }
    export async function saveVariable(name, value, { secret }) { log(name + " " + secret + " " + value.length); return { ok: true }; }
  `;
  const files = { "agents/brief/scripts/slack-setup.mjs": stub };
  const log = (c: ReturnType<typeof copy>) => (existsSync(join(c.root, "agents/brief/log.txt")) ? c.read("agents/brief/log.txt").trim().split("\n") : []);
  let c = owned(files);
  let r = await c.lines("setup --dry-run", []);
  assert.equal(r.code, 0);
  assert.deepEqual(r.asked, []);
  assert.deepEqual(log(c), []);
  for (const name of ["SLACK_BOT_TOKEN", "SLACK_SIGNING_SECRET", "LINES_BRIEF_CHANNEL", "LINES_OWNER", "LINES_REPO", "GITHUB_SANDBOX_TOKEN", "DATABASE_URL"]) assert.match(r.said, new RegExp(name));
  assert.match(r.said, /https:\/\/slack\.example\/make/);

  const sent: string[] = [];
  const hub = (status: number): typeof fetch => async (input) => (sent.push(String(input)), new Response("[]", { status }));
  r = await c.lines("setup", ["https://mine.example.com", "made-up/shop", TOKEN], { send: hub(200) });
  assert.equal(r.code, 0, r.said);
  assert.deepEqual(log(c), ["slack https://mine.example.com", "LINES_REPO false 12", `GITHUB_SANDBOX_TOKEN true ${TOKEN.length}`]);
  assert.deepEqual(sent, ["https://api.github.com/repos/made-up/shop/issues?per_page=1"]);
  assert.ok(!r.said.includes(TOKEN));

  // The workbench's part, where this copy has it: a refusal it means is said, and any other trouble is not shown.
  const part = (body: string) => ({ "apps/workbench/server/setup/setup.ts": `export const runCommand = null; export async function setUpSignIn({ address, owner, say }) { ${body} }` });
  for (const [body, code, says] of [
    ['say(owner + " at " + address); return { made: { slug: "x", installUrl: "https://github.example/install" }, wrote: ["LINES_GITHUB_APP_ID"] };', 0, /made-up-owner at https:\/\/mine\.example\.com[\s\S]*LINES_GITHUB_APP_ID[\s\S]*github\.example\/install/],
    ['throw Object.assign(new Error("You closed the page."), { name: "SetUpError", wrote: ["LINES_ADDRESS"] });', 1, /You closed the page\.[\s\S]*LINES_ADDRESS/],
    ['throw new Error("a key: hunter2");', 1, /Signing in is not set up/],
  ] as const) {
    c = owned({ ...files, ...part(body) });
    const here = process.cwd();
    r = await c.lines("setup", ["https://mine.example.com", "made-up/shop", TOKEN], { send: hub(200) });
    assert.equal(r.code, code, r.said);
    assert.match(r.said, says);
    assert.doesNotMatch(r.said, /hunter2/);
    assert.equal(process.cwd(), here);
  }

  for (const [typed, status, why] of [[["https://mine.example.com", "shop", TOKEN], 200, /not a repo/], [["https://mine.example.com", "made-up/shop", "hello"], 200, /not a GitHub token/], [["https://mine.example.com", "made-up/shop", TOKEN], 404, /will not let that token read/], [["nowhere"], 200, /not an address/], [[], 200, /not an address/]] as const) {
    c = owned(files);
    r = await c.lines("setup", [...typed], { send: hub(status) });
    assert.equal(r.code, 1);
    assert.match(r.said, why);
    assert.ok(!log(c).some((l) => l.startsWith("GITHUB")), "nothing of the repo's is saved");
    assert.ok(!r.said.includes(TOKEN));
  }
  assert.match((await copy(files).lines("setup", ["https://mine.example.com"])).said, /lines init first/);
});

test("what it cannot do, it says in one line, and exits 1; help names every command", async () => {
  const c = owned();
  for (const [command, why] of [["nope", /There is no lines nope/], ["accept", /Say which rule/], ["accept a b", /Say which rule/], ["accept ../x", /There is no rule/], ["sign size", /There is no rule size/], ["status --odd", /Unknown option/], ["cases nope", /no file nope/], ["cases from", /Say which repo/], ["cases from x", /not a repo/], ["setup", /nothing to set up/]] as const) {
    const r = await c.lines(command);
    assert.equal(r.code, 1, command);
    assert.match(r.said, why, command);
  }
  const help = (await c.lines("")).said;
  for (const command of ["init", "status", "accept", "sign", "except", "off", "on", "reopen", "delete", "brief", "cases", "race", "setup", "undo", "models", "new", "runs"]) assert.match(help, new RegExp(`lines .*${command}`), command);
  assert.doesNotMatch(help, /\bjob/i);
  for (const screen of ["the pit wall", "Sign", "Brief", "Connect"]) assert.match(/lines wall [\s\S]*?lines watch/.exec(help)![0], new RegExp(screen), `the wall says ${screen}`);
  assert.ok(help.split("\n").every((l) => l.length <= 124), "no line is longer than the rest of it");
});

test("the command itself runs, and takes what is piped in at each question", () => {
  const bin = fileURLToPath(new URL("../src/bin.ts", import.meta.url));
  const help = spawnSync(process.execPath, [bin], { encoding: "utf8" });
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /^lines: decision rules/);
  // No rule of any copy is named this, so it ends in plain words and writes nothing.
  const r = spawnSync(process.execPath, [bin, "accept", "no-such-rule-anywhere"], { encoding: "utf8", input: "no-such-rule-anywhere\n" });
  assert.equal(r.status, 1);
  assert.equal(r.stderr, "");
});

test("a race says how long each model's calls took, at the middle and in all, from its own rows", async () => {
  const { timeOf } = await import("@eve-lines/race");
  const row = (model: string, ms: number) => ({ case: "1", model, truth: "a", pick: "a", p: 1, usd: 0, ms, answeredBy: model, error: null });
  const rows = [row("x/one", 300), row("x/one", 100), row("x/one", 2000), row("x/two", 50)];
  assert.equal(timeOf({ rows }, "x/one"), "A call took 0.3 s at the middle, and 2.4 s in all.");
  assert.equal(timeOf({ rows }, "x/two"), "A call took 0.1 s at the middle, and 0.1 s in all.");
  assert.equal(timeOf({ rows }, "x/none"), "No call was timed.");
});

test("a running race says every few seconds what came back, what failed and how, and what it spent, never a case's words", async () => {
  const { progress, progressLine, PROGRESS_MS } = await import("../src/race.ts");
  const row = (error: string | null, usd: number | null) => ({ case: "made-up#1", model: "x/one", truth: "big", pick: error ? null : "big", p: error ? null : 0.9, usd, ms: 10, answeredBy: error ? null : "x/one", error });
  assert.ok(PROGRESS_MS <= 5000);
  assert.equal(progressLine([], 4), "  0 of 4 calls back, 0 failed. 0.00 cents spent so far.");
  assert.equal(
    progressLine([row(null, 0.0002), row("AI_RetryError 429", null), row("AI_RetryError 429", null), row("GatewayInvalidRequestError 400", null)], 10),
    "  4 of 10 calls back, 3 failed, most as AI_RetryError 429 (2). 0.02 cents spent so far.",
  );

  const said: string[] = [];
  const io = { say: (line: string) => said.push(line) } as never;
  // It waits for the line itself, not for a moment by which a busy machine may not have said it.
  const heard = async (which: string, there: () => boolean) => {
    for (const end = Date.now() + 5_000; !there(); await new Promise((r) => setTimeout(r, 5))) assert.ok(Date.now() < end, `${which} never came. Said ${said.length} times, last: ${said.at(-1)?.trim() ?? "nothing"}`);
  };
  const going = progress(io, 2, 5);
  await heard("The second line before any call is back", () => said.length >= 2);
  assert.match(said[0] ?? "", /^ {2}0 of 2 calls back/);
  going.onRow(row(null, 0.0001));
  await heard("The line that says one call is back", () => /1 of 2 calls back/.test(said.at(-1) ?? ""));
  assert.match(said.at(-1) ?? "", /^ {2}1 of 2 calls back, 0 failed\. 0\.01 cents spent so far\.$/);
  going.stop();
  const quiet = said.length;
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(said.length, quiet, "it stops when the race does");
});
