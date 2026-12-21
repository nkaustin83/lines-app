import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { GENERATED } from "@eve-lines/rules";

import { runCli } from "../src/cli.ts";
import { asksIn, briefIn, firstFrom, openPage, ownSource, pageOf, signAddress } from "../src/wall.ts";

const REPO = new URL("../../../", import.meta.url);
/** The table as Lines makes it, from its own file. */
const TABLE = /create table if not exists "lines_asks" \([^;]*;/.exec(readFileSync(new URL("agents/brief/tables.sql", REPO), "utf8"))![0];
const NOW = new Date(2026, 11, 20, 12, 0, 0);
const temps: string[] = [];
after(() => temps.forEach((t) => rmSync(t, { recursive: true, force: true })));

/** A copy with the rules this repo has, and nothing else. */
function copy(): string {
  const root = mkdtempSync(join(tmpdir(), "lines-wall-"));
  temps.push(root);
  mkdirSync(join(root, "config"));
  cpSync(new URL("rules", REPO), join(root, "rules"), { recursive: true });
  cpSync(new URL("config/owner.json", REPO), join(root, "config", "owner.json"));
  return root;
}
/**
 * A copy of its own, with one rule, type, that a made-up owner wrote, accepted, raced and signed through lines itself, as a stranger's
 * copy has it. No test leans on the owner of this repo and his yes: in a stranger's copy his rules are drafts.
 */
async function signed(): Promise<string> {
  const root = mkdtempSync(join(tmpdir(), "lines-wall-own-"));
  temps.push(root);
  const put = (path: string, text: string) => (mkdirSync(join(root, path, ".."), { recursive: true }), writeFileSync(join(root, path), text));
  const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;
  put("config/owner.json", json({ github: null }));
  put("rules/lists.json", json({ kind: "lines-lists", version: 1, about: "Made up.", projects: ["shop"], workflows: ["new-issues"], types: ["label"] }));
  put("rules/brief.json", json({ kind: "lines-brief", version: 1, project: "shop", workflow: "new-issues" }));
  put(GENERATED, "stale\n");
  put("cases/mine.json", json({ kind: "lines-cases", from: "made-up", cases: Array.from({ length: 300 }, (_, i) => ({ id: `made-up#${i}`, title: `It is ${i % 2 ? "big" : "small"}`, body: "made up", picks: { type: i % 2 ? "big" : "small" } })) }));
  let minute = 0;
  const run = async (command: string, typed: string[] = []) => {
    const said: string[] = [];
    const left = [...typed];
    const code = await runCli(command.split(" "), { root, env: { LINES_DECISION_MODEL: "mock" }, person: true, say: (l) => said.push(l), ask: async () => left.shift() ?? null, now: () => new Date(Date.UTC(2026, 11, 10, 20, minute++)) });
    assert.equal(code, 0, `lines ${command}: ${said.join("\n")}`);
  };
  await run("init", ["@Made-Up-Owner"]);
  await run("new type", ["", "", "How big is it?", "big: It is big.", "small: It is small.", "", "", "yes", "label"]);
  await run("accept type", ["type"]);
  await run("race type --cases mine --go --cap 0");
  await run("sign type", ["type"]);
  return root;
}
/** A rule's name as the wall shows it: whole when it fits, else its start and "…". */
const shown = (said: string, id: string) => said.split(/[\s│]+/).some((w) => w === id || (w.endsWith("…") && w.length > 4 && id.startsWith(w.slice(0, -1))));
const everything = (root: string) => readdirSync(root, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${join(f.parentPath, f.name)} ${readFileSync(join(f.parentPath, f.name), "utf8")}`).sort();

async function database() {
  const db = new PGlite();
  const asked: string[] = [];
  const query = async (text: string, params: readonly unknown[]) => {
    asked.push(text);
    return (await db.query(text, [...params])).rows as Record<string, unknown>[];
  };
  const add = (id: string, at: number, more: Partial<Record<"way" | "name" | "rule" | "model" | "outcome", string | null> & { costUsd: number | null }> = {}) => {
    const row = { way: "key", name: "a script", rule: "type", model: "made-up/one", outcome: "sure", costUsd: 0.00004, ...more };
    return db.query(`insert into "lines_asks" ("id", "at", "way", "connection", "userId", "name", "rule", "model", "outcome", "costUsd") values ($1, $2, $3, 'connection-id', 'person-id', $4, $5, $6, $7, $8)`, [id, new Date(at).toISOString(), row.way, row.name, row.rule, row.model, row.outcome, row.costUsd]);
  };
  return { db, query, asked, add };
}

async function lines(root: string, command: string, more: { person?: boolean; screen?: boolean; env?: Record<string, string> } = {}) {
  const said: string[] = [];
  const was = globalThis.fetch;
  globalThis.fetch = (async () => assert.fail("the network was called")) as typeof fetch;
  try {
    const code = await runCli(command.split(" "), { root, env: more.env ?? {}, person: more.person ?? false, screen: more.screen ?? false, say: (l) => said.push(l), ask: async () => assert.fail("nothing is asked"), now: () => NOW });
    return { code, said: said.join("\n") };
  } finally {
    globalThis.fetch = was;
  }
}

test("the asks come from lines_asks, oldest first, each once, with no id of a person or an application, and only by select", async () => {
  const { db, query, asked, add } = await database();
  const at = NOW.getTime();
  assert.deepEqual(await asksIn(query, at), [], "a database with no such table yet has none");
  await db.exec(TABLE);
  await add("b", at - 1000, { outcome: "approval required" });
  await add("a", at - 5000, { name: null, rule: null, model: null, outcome: "not on", costUsd: null });
  await add("c", at - 500, { name: null, way: "signed-in" });
  await add("old", at - 90_000_000);
  await add("odd", at - 400, { outcome: "a word from later" });
  const rows = await asksIn(query, firstFrom(at));
  assert.deepEqual(rows.map((r) => [r.id, r.from, r.rule, r.ended, r.costUsd]), [["a", "a key", null, "not on", null], ["b", "a script", "type", "approval required", 0.00004], ["c", "an application", "type", "sure", 0.00004]]);
  assert.doesNotMatch(JSON.stringify(rows), /connection-id|person-id/);
  assert.ok(asked.every((text) => /^select /.test(text)));
  await db.close();
});

test("after the first read it asks only for what came since, and a little before, so one that landed late is not missed", async () => {
  const since: number[] = [];
  const source = ownSource({ root: copy(), now: () => NOW }, async (text, params) => (/lines_asks/.test(text) ? since.push(Date.parse(String(params[0]))) : 0, []));
  await source(null);
  await source(NOW.getTime());
  assert.deepEqual(since, [firstFrom(NOW.getTime()), NOW.getTime() - 10_000]);
  const early = new Date(2026, 11, 20, 0, 10, 0).getTime();
  assert.equal(firstFrom(early), early - 30 * 60_000, "the half hour may begin yesterday");
});

test("in words, with no database, it names every rule there is, says the asks are not read, and writes nothing", async () => {
  const root = copy();
  // A rule whose name is longer than its column: the wall shows its start and "…", in this repo as in a stranger's copy.
  const long = "a-rule-with-a-long-name";
  mkdirSync(join(root, "rules", long));
  writeFileSync(join(root, "rules", long, "rule.json"), JSON.stringify({ kind: "lines-rule", version: 1, id: long, question: "Made up: is it long?", options: [{ id: "long", sentence: "It is long." }, { id: "short", sentence: "It is short." }], wayOut: null, floor: "ask", undo: true, outsideEffect: false, askOnly: [], draftedBy: "made-up-person", acceptedBy: null, acceptedAt: null }));
  writeFileSync(join(root, "rules", long, "labels.json"), JSON.stringify({ kind: "lines-rule-labels", version: 1, project: "shop", workflow: "new-issues", type: "label", tags: [] }));
  const before = everything(root);
  const { code, said } = await lines(root, "wall");
  assert.equal(code, 0);
  for (const id of readdirSync(join(root, "rules"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) assert.ok(shown(said, id), id);
  assert.doesNotMatch(said, new RegExp(`\\b${long}\\b`), "the long name is cut");
  assert.match(said, /Not read\./);
  assert.doesNotMatch(said, /\u001b|SPENT|LIVE/);
  assert.deepEqual(everything(root), before);
});

test("the made-up day needs no database, and never asks one that is there", async () => {
  const { code, said } = await lines(copy(), "wall --made-up", { env: { DATABASE_URL: "not an address" } });
  assert.equal(code, 0);
  assert.match(said, /A made-up day\. No model is called\./);
  assert.match(said, /SPENT ON ASKS/);
});

test("a database that cannot be read is said by the kind of its error alone, and a word too many is refused", async () => {
  const word = "a-word-no-one-should-see";
  const { code, said } = await lines(copy(), "wall", { env: { DATABASE_URL: `postgres://127.0.0.1:1/${word}` } });
  assert.equal(code, 1);
  assert.match(said, /^The database at DATABASE_URL could not be read \(\w+\)\.$/);
  assert.doesNotMatch(said, new RegExp(word));
  assert.equal((await lines(copy(), "wall type")).code, 1);
  assert.match((await lines(copy(), "wall --look blue")).said, /paper, or night/);
});

test("a rule with a race no one answered waits, with the very lines lines sign would sign. Once signed, it does not", async () => {
  const root = await signed();
  // The shipped race, as if it were this rule's and run at this time: its name and its time stand in the race and in each line.
  const shipped = readFileSync(new URL("packages/shapes/examples/race.made-up.json", REPO), "utf8").replaceAll('"made-up-kind"', '"type"');
  const run = JSON.parse(shipped);
  const ranAt = (at: string) => shipped.replaceAll(run.ranAt, at);
  const source = ownSource({ root, now: () => NOW }, null);
  const of = async (id: string) => (await source(null)).signs!.find((s) => s.id === id)!;
  assert.equal((await of("type")).state, "signed");
  mkdirSync(join(root, "cases", "race"), { recursive: true });
  writeFileSync(join(root, "cases", "race", "type-newer.json"), ranAt("2026-12-20T12:00:00.000Z"));
  const waits = await of("type");
  assert.equal(waits.state, "waits");
  const best = run.models.find((m: { id: string }) => m.id === waits.race!.model);
  assert.deepEqual(waits.lines.map((l) => [l.call, l.file]), [[best.line.call, best.line.file]]);
  // A size of its own as well: the wall reads a race file again when its size or its time changed, and two writes may share a tick.
  writeFileSync(join(root, "cases", "race", "type-newer.json"), `${ranAt("2026-12-01T12:00:00.000Z")}\n`);
  assert.equal((await of("type")).state, "signed", "a race older than the signature waits for nothing");
  writeFileSync(join(root, "cases", "race", "not-a-race.json"), "{");
  assert.equal((await of("type")).state, "signed", "and a file that is no race is passed over");
});

test("the page is the copy's own, over https, with the rule's name and nothing else, and no shell ever reads it", () => {
  const root = mkdtempSync(join(tmpdir(), "lines-page-"));
  temps.push(root);
  mkdirSync(join(root, "config"));
  const named = (app: unknown) => (writeFileSync(join(root, "config", "address.json"), JSON.stringify({ app })), pageOf(root));
  assert.equal(pageOf(join(root, "nowhere")), null);
  for (const app of ["http://localhost:4390", "http://127.0.0.1:4390", "http://[::1]:4390"]) assert.equal(named(app)?.origin, app, "a Lines on this very machine has no certificate");
  for (const app of ["http://localhost.lines.example", "http://127.0.0.1.lines.example", "http://0.0.0.0", "http://lines.example", "file:///c:/x.exe", "not an address", null, 7, "https://name@lines.example"]) assert.equal(named(app), null, String(app));
  const page = named("https://lines.example/")!;
  assert.equal(signAddress(page, "is-bug"), "https://lines.example/admin.html?sign=is-bug");
  assert.equal(signAddress(page, "a&b=c"), "https://lines.example/admin.html?sign=a%26b%3Dc");
  for (const platform of ["win32", "darwin", "linux"]) {
    const started: unknown[][] = [];
    const start = ((...args: unknown[]) => (started.push(args), { on() {}, unref() {}, pid: 1 })) as never;
    assert.equal(openPage("https://lines.example/admin.html?sign=is-bug", platform, start), true);
    assert.equal(started.length, 1);
    assert.equal((started[0]![1] as string[]).at(-1), "https://lines.example/admin.html?sign=is-bug");
    assert.equal((started[0]![2] as { shell: boolean }).shell, false);
  }
  assert.equal(openPage("https://lines.example", "linux", (() => { throw new Error("none"); }) as never), false);
});

test("the last Brief comes from its own record and its own cards alone, and is read again every half minute, not every five seconds", async () => {
  const { db, query, asked } = await database();
  assert.deepEqual(await briefIn(query), { at: null, filed: 0, asked: 0, waits: 0, sureNo: 0, items: [] }, "a database with none yet");
  const { makeTables } = await import("@eve-lines/lane");
  await makeTables({ query: async (text, params) => ({ rows: (await db.query(text, params)).rows }) });
  const dec = (n: number) => `dec_${String(n).padStart(24, "0")}`;
  const ticket = (n: number, more: object) => ({ id: `tkt_${String(n).padStart(24, "0")}`, decisionId: dec(n), rule: "type", subject: `made-up/shop#${n}`, pick: "bug", rank: 0, probability: 0.9, confidence: null, band: "sure", floor: false, undo: true, outsideEffect: false, modelId: "made-up/one", createdAt: NOW.toISOString(), state: "open", ...more });
  const tickets = [ticket(1, { state: "applied", appliedBy: "lines:brief" }), ticket(2, {}), ticket(3, { form: "flag", rule: "is-bug", pick: "no" }), ticket(4, { floor: true, band: "unsure" }), ticket(9, {})];
  for (const t of tickets) await db.query(`insert into lines_tickets (id, body) values ($1, $2)`, [t.id, JSON.stringify(t)]);
  const brief = (at: string, cards: number[]) => db.query(`insert into lines_briefs (body) values ($1)`, [JSON.stringify({ at, repo: "made-up/shop", waiting: 0, cards: cards.map((n) => ({ rule: tickets.find((t) => t.decisionId === dec(n))!.rule, subject: `made-up/shop#${n}`, decisionId: dec(n) })) })]);
  await brief("2026-12-19T14:00:00.000Z", [9]);
  await brief("2026-12-20T14:00:00.000Z", [1, 2, 3, 4]);
  asked.length = 0;
  const got = await briefIn(query);
  assert.equal(got.at, "2026-12-20T14:00:00.000Z");
  assert.deepEqual([got.filed, got.asked], [1, got.items.length - 1]);
  assert.deepEqual(got.items.map((i) => [i.subject, i.pick, i.filed]).slice(0, 2), [["made-up/shop#1", "bug", true], ["made-up/shop#2", "bug", false]]);
  assert.equal(got.items.find((i) => i.subject === "made-up/shop#4")!.pick, null, "on its floor it suggested none");
  assert.ok(asked.every((text) => /^select /.test(text)) && asked.length === 2);
  let at = NOW.getTime();
  const reads: string[] = [];
  const source = ownSource({ root: copy(), now: () => new Date(at) }, async (text, params) => (reads.push(text), await query(text, params)));
  await db.exec(TABLE);
  for (let i = 0; i < 12; i++, at += 5_000) await source(null);
  assert.equal(reads.filter((t) => /lines_briefs/.test(t)).length, 2);
  await db.close();
});
