// lines watch, from the command's side: what it finds, what it says where no screen can be drawn, and that no other command leans on it.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

import { parseRaceRun, type RaceRun } from "@eve-lines/race";

import { HELP, runCli } from "../src/cli.ts";
import { newest } from "../src/race.ts";
import { racesIn } from "../src/watch.ts";

const temps: string[] = [];
after(() => temps.forEach((t) => rmSync(t, { recursive: true, force: true, maxRetries: 5 })));
const path = (of: string) => fileURLToPath(new URL(of, import.meta.url));
const MADE_UP = parseRaceRun(JSON.parse(readFileSync(path("../../shapes/examples/race.made-up.json"), "utf8")));
const race = (more: Partial<RaceRun> = {}): RaceRun => ({ ...MADE_UP, rule: "size", from: "public", ...more });
const mock = (more: Partial<RaceRun> = {}): RaceRun => {
  const to = "mock/decision-1";
  const one = MADE_UP.models[0]!;
  return race({ models: [{ ...one, id: to, line: null, why: "Made up." }], rows: MADE_UP.rows.filter((r) => r.model === one.id).map((r) => ({ ...r, model: to, answeredBy: to })), ...more });
};

function folder(races: Record<string, unknown> = {}) {
  const root = mkdtempSync(join(tmpdir(), "lines-watch-"));
  temps.push(root);
  mkdirSync(join(root, "cases", "race"), { recursive: true });
  for (const [name, run] of Object.entries(races)) writeFileSync(join(root, "cases", "race", name), JSON.stringify(run));
  return root;
}
const everything = (root: string) => readdirSync(root, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${join(f.parentPath, f.name)} ${readFileSync(join(f.parentPath, f.name), "utf8").length}`).sort();

async function lines(root: string, command: string, more: { person?: boolean; env?: Record<string, string> } = {}) {
  const said: string[] = [];
  const called: string[] = [];
  const never = (async (to: unknown) => {
    called.push(String(to));
    throw new Error("a model, or the network, was called");
  }) as typeof fetch;
  const was = globalThis.fetch;
  globalThis.fetch = never;
  try {
    const code = await runCli(command.split(" "), { root, env: { AI_GATEWAY_API_KEY: "made-up", ...more.env }, person: more.person ?? false, say: (l) => said.push(l), ask: async () => assert.fail("nothing is asked"), now: () => new Date(), send: never });
    assert.deepEqual(called, []);
    return { code, said: said.join("\n") };
  } finally {
    globalThis.fetch = was;
  }
}

test("with no rule it is the made-up race, in words where no screen can be drawn. Nothing is called and nothing is written", async () => {
  const root = folder();
  const before = everything(root);
  for (const person of [false, true]) {
    const r = await lines(root, "watch", { person });
    assert.equal(r.code, 0);
    assert.match(r.said, /^made-up-kind's race of Dec \d+, 2026\. A made-up race\. No model is called\.\n {2}made-up\/alder-1: right \d+ of 150/);
    assert.match(r.said, /3 failed/);
    assert.match(r.said, /Kept in packages\/shapes\/examples\/race\.made-up\.json\.$/);
    assert.doesNotMatch(r.said, /\u001b/);
  }
  assert.deepEqual(everything(root), before);
});

test("with a rule it is that rule's newest kept race, a real one before the mock's, and never another rule's", async () => {
  const root = folder({
    "size-old.json": race({ ranAt: "2026-12-01T12:00:00.000Z" }),
    "size-new.json": race({ ranAt: "2026-12-10T12:00:00.000Z" }),
    "size-mock.json": mock({ ranAt: "2026-12-18T12:00:00.000Z" }),
    "other.json": race({ rule: "color", ranAt: "2026-12-19T12:00:00.000Z" }),
    "web-races.json": { kind: "made-up rows" },
  });
  const before = everything(root);
  const r = await lines(root, "watch size");
  assert.match(r.said, /^size's race of Dec 10, 2026\. No model is called\./);
  assert.match(r.said, /Kept in cases\/race\/size-new\.json\./);
  assert.deepEqual(everything(root), before);
});

test("with no kept race it says whether there is such a rule at all, and sends no one to race a rule that is not there", async () => {
  const rule = (id: string) => JSON.stringify({ kind: "lines-rule", version: 1, id, question: "Made up: which is it?", options: [{ id: "big", sentence: "It is big." }, { id: "small", sentence: "It is small." }], wayOut: null, floor: "ask", undo: true, outsideEffect: false, askOnly: [], draftedBy: "made-up-person", acceptedBy: null, acceptedAt: null });
  const put = (root: string, id: string, text = rule(id)) => {
    mkdirSync(join(root, "rules", id), { recursive: true });
    writeFileSync(join(root, "rules", id, "rule.json"), text);
  };
  const today = (id: string) => `There is no kept race of ${id}. lines race ${id} runs one, and lines watch alone replays a made-up one.`;
  const said = async (root: string, id: string) => {
    const before = everything(root);
    const r = await lines(root, `watch ${id}`);
    assert.deepEqual(everything(root), before);
    return [r.code, r.said];
  };

  const root = folder({ "gone.json": race({ rule: "gone", ranAt: "2026-12-10T12:00:00.000Z" }) });
  put(root, "shape");
  put(root, "color");
  assert.deepEqual(await said(root, "size"), [1, "There is no rule size. There is: color, shape. lines watch alone replays a made-up race."]);
  assert.deepEqual(await said(root, "shape"), [1, today("shape")], "a rule that is there, and has no race yet");
  const gone = await lines(root, "watch gone");
  assert.equal(gone.code, 0, "a kept race still plays when its rule was removed");
  assert.match(gone.said, /^gone's race of Dec 10, 2026\. No model is called\./);

  // Its own file is there and cannot be read, or names another rule: lines race says what is wrong with it.
  put(root, "torn", "{ not a rule");
  put(root, "misnamed", rule("other"));
  for (const id of ["torn", "misnamed"]) assert.deepEqual(await said(root, id), [1, today(id)]);
  assert.deepEqual(await said(root, "size"), [1, "There is no rule size. There is: color, shape. lines watch alone replays a made-up race."], "another rule's torn file hides nothing");

  // No rules at all, and rules that cannot be read at all.
  assert.deepEqual(await said(folder(), "size"), [1, "There is no rule size. lines watch alone replays a made-up race."]);
  const shut = folder();
  writeFileSync(join(shut, "rules"), "a file, where the folder goes");
  assert.deepEqual(await said(shut, "size"), [1, today("size")]);
});

test("a race pressed on the web counts too, and the newest of the two places wins", async () => {
  const asked: unknown[] = [];
  const found = await racesIn(async (text, params) => {
    asked.push(text, params);
    return [
      { id: "871fde39-0000-4000-8000-000000000000", run: race({ ranAt: "2026-12-18T12:00:00.000Z" }) },
      { id: "00000000-0000-4000-8000-000000000000", run: { not: "a race" } },
    ];
  }, "size");
  assert.match(String(asked[0]), /^select /);
  assert.deepEqual(asked[1], ["size"]);
  assert.deepEqual(found.map((f) => f.kept), ["your database, lines_races 871fde39"]);
  const here = { run: race({ ranAt: "2026-12-10T12:00:00.000Z" }), kept: "a file", madeUp: false };
  assert.equal(newest([here, ...found])?.kept, found[0]?.kept);
  assert.equal(newest([{ ...here, run: race({ ranAt: "2026-12-19T12:00:00.000Z" }) }, ...found])?.kept, "a file");
});

test("a database that cannot be read is said, by no address and no password, and the files still count", async () => {
  const root = folder({ "size-new.json": race() });
  const r = await lines(root, "watch size", { env: { DATABASE_URL: ["postgres://someone", "a-password@127.0.0.1:1/none"].join(":") } });
  assert.equal(r.code, 0);
  assert.match(r.said, /^The database at DATABASE_URL could not be read \(\w+\)\. So only the races in cases\/race are looked at\./);
  assert.doesNotMatch(r.said, /a-password|127\.0\.0\.1/);
  assert.match(r.said, /Kept in cases\/race\/size-new\.json\./);
});

test("a word it does not know is said, and nothing is drawn", async () => {
  const root = folder();
  assert.equal((await lines(root, "watch --look blue")).said, "--look is paper, or night.");
  assert.equal((await lines(root, "watch one two")).said, "Say one rule, or none: lines watch <rule>.");
  assert.match(HELP, /lines watch \[<rule>\]/);
});

/** Runs a piece of code in a Node of its own, where the package that draws fails when it is loaded, or is a stand-in. */
function alone(code: string, stand: string) {
  const hooks = `import { registerHooks } from "node:module"; registerHooks({ resolve: (name, from, next) => (name === "@eve-lines/watch" || name === "tui" ? { url: "stand:in", shortCircuit: true } : next(name, from)), load: (url, from, next) => (url === "stand:in" ? { format: "module", shortCircuit: true, source: ${JSON.stringify(stand)} } : next(url, from)) });`;
  const r = spawnSync(process.execPath, ["--import", `data:text/javascript,${encodeURIComponent(hooks)}`, "--input-type=module", "-e", code], { encoding: "utf8", cwd: path("..") });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const io = (root: string, screen: boolean) => `{ root: ${JSON.stringify(root)}, env: {}, person: true, screen: ${screen}, say: (l) => console.log(l), ask: async () => null, now: () => new Date() }`;
const run = (root: string, argv: string[], screen: boolean) => `const { runCli } = await import(${JSON.stringify(new URL("../src/cli.ts", import.meta.url).href)}); process.exitCode = await runCli(${JSON.stringify(argv)}, ${io(root, screen)});`;
const BROKEN = `throw new Error("the framework was loaded")`;

test("no other command loads the framework, so none waits on it or breaks with it", () => {
  const root = folder();
  mkdirSync(join(root, "config"));
  writeFileSync(join(root, "config", "owner.json"), JSON.stringify({ github: null }));
  cpSync(path("../../../rules/lists.json"), join(root, "rules", "lists.json"));
  for (const argv of [["status"], ["help"], ["cases"], ["watch"]]) {
    const r = alone(run(root, argv, false), BROKEN);
    assert.doesNotMatch(r.err, /the framework was loaded/, argv.join(" "));
    assert.equal(r.code, 0, `${argv.join(" ")}: ${r.out}${r.err}`);
    assert.ok(r.out.length > 0, `${argv.join(" ")}: ${r.err}`);
  }
  // The control: where a screen can be drawn, watch is the one that does load it.
  const drawn = alone(run(root, ["watch"], true), BROKEN);
  assert.notEqual(drawn.code, 0);
  assert.match(drawn.err, /the framework was loaded/);
});

test("at a keyboard, on a terminal, the race is handed to the screen, with the look and the stillness asked for", () => {
  const root = folder({ "size-new.json": race() });
  const told = `export const watch = async (o) => { console.log(JSON.stringify({ ...o, run: o.run.rule })); return 7; };`;
  const r = alone(run(root, ["watch", "size", "--look", "paper", "--still"], true), told);
  assert.equal(r.code, 7, r.err);
  const { date, ...rest } = JSON.parse(r.out);
  assert.match(date, /^Dec \d+, 2026$/);
  assert.deepEqual(rest, { run: "size", kept: "cases/race/size-new.json", madeUp: false, look: "paper", still: true });
});

test("--blocks starts the race in squares; --braille, now the default, is still taken and asks for nothing", () => {
  const root = folder({ "size-new.json": race() });
  const told = `export const watch = async (o) => { console.log(JSON.stringify({ blocks: o.blocks ?? null, braille: o.braille ?? null })); return 0; };`;
  const asked = (...flags: string[]) => {
    const r = alone(run(root, ["watch", "size", ...flags], true), told);
    assert.equal(r.code, 0, r.err);
    return JSON.parse(r.out);
  };
  assert.deepEqual(asked("--blocks"), { blocks: true, braille: null });
  assert.deepEqual(asked(), { blocks: null, braille: null });
  assert.deepEqual(asked("--braille"), { blocks: null, braille: null });
  assert.deepEqual(asked("--braille", "--blocks"), { blocks: true, braille: null });
});

test("--check-font prints every dot and every square the race draws, in the engine's own order, and reads and writes nothing", async () => {
  const root = folder();
  const before = everything(root);
  const { DOTS, SQUARES } = await import("@eve-lines/watch/font");
  assert.equal(DOTS.length, 256);
  assert.equal(new Set(SQUARES).size, 256);
  for (const person of [false, true]) {
    const r = await lines(root, "watch --check-font", { person });
    assert.equal(r.code, 0);
    const said = r.said.split("\n");
    assert.match(said[0]!, /^How this terminal's font draws the race's dots and squares\. No race is started, and nothing of yours is read\.$/);
    const rows = said.filter((l) => /^ {2}[\u2800-\u28FF]{16} {8}/u.test(l));
    assert.equal(rows.length, 16);
    assert.deepEqual(rows.map((l) => [...l.trim()].slice(0, 16).join("")).join(""), DOTS.join(""));
    assert.deepEqual(rows.map((l) => [...l.trim()].slice(-16).join("")).join(""), SQUARES.join(""));
    assert.equal(said.filter((l) => l.includes("\u2580".repeat(20))).length, 6, "the half-block Squares paints in");
    assert.match(said[2]!, /^ {2}Dots +Squares +Top halves$/);
    assert.match(r.said, /A top half in one colour fills only the top of its cell, so stripes there are right\./);
    assert.match(r.said, /press B for dots/);
    // The font's own words: where it is, and where to read how to install it. It promises no size: at some, a thin line remains.
    assert.deepEqual(said.slice(-1), ["The README says how to install it, and which sizes to use."]);
    assert.match(said.at(-2)!, /Lines Grid Mono, in packages\/watch\/fonts, draws both\.$/);
    assert.doesNotMatch(r.said, /no band|THIRD-PARTY/);
  }
  assert.doesNotMatch(HELP, /no band/);
  assert.deepEqual(everything(root), before);
});

test("--check-font loads no framework, even where a screen can be drawn, and takes no rule", async () => {
  const root = folder({ "size-new.json": race() });
  for (const screen of [false, true]) {
    const r = alone(run(root, ["watch", "--check-font"], screen), BROKEN);
    assert.equal(r.code, 0, r.err);
    assert.doesNotMatch(r.err, /the framework was loaded/);
    assert.match(r.out, /^How this terminal's font draws the race's dots and squares\./);
  }
  const named = await lines(root, "watch size --check-font", { person: true });
  assert.notEqual(named.code, 0);
  assert.equal(named.said, "--check-font takes no rule: lines watch --check-font.");
});

test("the package that draws has no way to call a model, reach the network, or write a file", () => {
  const from = path("../../watch/src");
  const files = readdirSync(from, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts"));
  assert.ok(files.length >= 5 && existsSync(join(from, "app.ts")));
  const named = new Set(files.flatMap((f) => [...readFileSync(join(from, f), "utf8").matchAll(/from "([^"]+)"/g)].map((m) => m[1]!).filter((n) => !n.startsWith("."))));
  assert.deepEqual([...named].sort(), ["@eve-lines/race/run", "@eve-lines/race/words", "tui"]);
  for (const f of files) assert.doesNotMatch(readFileSync(join(from, f), "utf8"), /\bfetch\(|import\(|node:/, f);
});
