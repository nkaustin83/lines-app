// The Brief's build makes its own list of rules right before anything else: scripts/rules-list.mjs, over the engine's listForBuild.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

import { briefRulesSource, GENERATED, giveYes, type Files } from "@eve-lines/rules";

import { withChange } from "../../../packages/rules/src/files.ts";
import { NOT_PROVED } from "../../../packages/rules/src/yes.ts";
import { accepted, files, given, json, labelsOf, ruleOf } from "../../../packages/rules/test/made-up.ts";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const temps: string[] = [];
after(() => temps.forEach((t) => rmSync(t, { recursive: true, force: true })));
const sorted = (text: string) => text.replaceAll("\r\n", "\n");

/** A made-up copy on disk, with this lane's script in it and the packages it calls, and what the script does there. */
function copyOf(at: Files) {
  const dir = mkdtempSync(join(tmpdir(), "lines-list-"));
  temps.push(dir);
  const put = (path: string, text: string) => (mkdirSync(dirname(join(dir, path)), { recursive: true }), writeFileSync(join(dir, path), text));
  for (const [path, text] of Object.entries(at)) put(path, text);
  put("agents/brief/package.json", '{ "type": "module" }\n');
  cpSync(join(repo, "agents/brief/scripts/rules-list.mjs"), join(dir, "agents/brief/scripts/rules-list.mjs"), { recursive: true });
  mkdirSync(join(dir, "agents/brief/node_modules/@eve-lines"), { recursive: true });
  symlinkSync(join(repo, "packages/rules"), join(dir, "agents/brief/node_modules/@eve-lines/rules"), "junction");
  const build = () => {
    const { status, stdout, stderr } = spawnSync(process.execPath, ["scripts/rules-list.mjs"], { cwd: join(dir, "agents/brief"), encoding: "utf8" });
    return { status, said: stdout.trim(), why: stderr.trim() };
  };
  return { build, put, gone: (path: string) => rmSync(join(dir, path), { recursive: true }), list: () => readFileSync(join(dir, GENERATED), "utf8") };
}
const size = accepted("size");
const color = accepted("color");
const whole = async (rules: Record<string, object>, more: Files = {}): Promise<Files> => {
  const at = { ...files(rules as never), ...more };
  return { ...at, [GENERATED]: await briefRulesSource(at) };
};

test("a list that is current is left to the byte, and the log says how many rules are in it", async () => {
  const at = await whole({ size, color }, { "rules/color/labels.json": json(labelsOf({ runs: "asked" })) });
  const copy = copyOf(at);
  assert.deepEqual(copy.build(), { status: 0, said: "The Brief's list of rules is current: 2 rules, 1 in the Brief and 1 only when asked.", why: "" });
  assert.equal(copy.list(), at[GENERATED]);
});

test("a rule turned off, and one no one accepted, are out of a stale list before the build goes on", async () => {
  const at = await whole({ size, color });
  // An update with a step forgotten: the owner's Off came, and one rule lost its yes, and the list did not follow.
  const off = await giveYes(at, { kind: "off", rule: "size" }, given("2026-12-10T13:00:00-08:00", { via: "hosted", proved: true }));
  assert.ok(off.ok);
  const now: Files = { ...withChange(at, off.files), "rules/color/rule.json": json(ruleOf("color")), [GENERATED]: at[GENERATED]! };
  const copy = copyOf(now);
  assert.deepEqual(copy.build(), { status: 0, said: "The Brief's list of rules was stale, so this build wrote it again from rules/: 0 rules, 0 in the Brief and 0 only when asked. It takes from the Brief: color, size.", why: "" });
  assert.equal(sorted(copy.list()), await briefRulesSource(now));
  assert.match(copy.build().said, /^The Brief's list of rules is current: 0 rules,/, "and a copy with no rule accepted still builds");
});

test("an Off from the web that Lines did not prove is the owner's changes nothing, and the build keeps the rule in the Brief", async () => {
  const at = await whole({ size, color });
  for (const how of [{ via: "hosted" }, { via: "hosted", proved: false }]) {
    assert.deepEqual(await giveYes(at, { kind: "off", rule: "size" }, given("2026-12-10T13:00:00-08:00", how)), { ok: false, why: NOT_PROVED }, JSON.stringify(how));
  }
  const copy = copyOf(at);
  assert.deepEqual(copy.build(), { status: 0, said: "The Brief's list of rules is current: 2 rules, 2 in the Brief and 0 only when asked.", why: "" });
  assert.equal(copy.list(), at[GENERATED]);
});

test("a list left half merged, or not there, is written again, and never a word of a rule is said", async () => {
  const at = await whole({ size });
  const merged = copyOf({ ...at, [GENERATED]: `<<<<<<< ours\n${at[GENERATED]}=======\n>>>>>>> theirs\n` });
  const gone = copyOf(at);
  gone.gone(GENERATED);
  const now = "this build wrote it again from rules/: 1 rule, 1 in the Brief and 0 only when asked.";
  for (const [copy, said] of [[merged, `The Brief's list of rules was stale, so ${now}`], [gone, `The Brief's list of rules could not be read, so ${now}`]] as const) {
    assert.deepEqual(copy.build(), { status: 0, said, why: "" });
    assert.equal(sorted(copy.list()), at[GENERATED]);
  }
});

test("where rules/ or a file in it cannot be read the build stops, names it, and writes nothing", async () => {
  const at = await whole({ size });
  for (const [what, harm, names] of [
    ["no rules/ at all", (c) => c.gone("rules"), /rules\//],
    ["no lists", (c) => c.gone("rules/lists.json"), /rules\/lists\.json/],
    ["no owner's file", (c) => c.gone("config/owner.json"), /config\/owner\.json/],
    ["a rule that is not JSON", (c) => c.put("rules/size/rule.json", "{"), /rules\/size\/rule\.json/],
    ["labels of no shape", (c) => c.put("rules/size/labels.json", "{}"), /rules\/size\/labels\.json/],
    ["the yeses half merged", (c) => c.put("rules/yeses.json", "<<<<<<< ours"), /rules\/yeses\.json/],
  ] as const satisfies readonly (readonly [string, (c: ReturnType<typeof copyOf>) => void, RegExp])[]) {
    const copy = copyOf({ ...at, [GENERATED]: `${at[GENERATED]}// stale\n` });
    harm(copy);
    const { status, said, why } = copy.build();
    assert.equal(status, 1, what);
    assert.equal(said, "", what);
    assert.match(why, /^This build stopped, so the version that is live stays as it is\. /, what);
    assert.match(why, names, what);
    assert.equal(copy.list(), `${at[GENERATED]}// stale\n`, what);
  }
});

test("the build runs it first, on Vercel and by hand, and nothing a lane runs does", () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const { scripts } = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  const first = "node scripts/rules-list.mjs && eve build";
  assert.equal(scripts.build, first);
  assert.ok((JSON.parse(read("vercel.json")) as { buildCommand: string }).buildCommand.startsWith(`${first} && `));
  for (const [name, command] of Object.entries(scripts)) if (name !== "build") assert.ok(!command.includes("rules-list"), name);
  for (const proof of ["prove-guard", "prove-brief", "prove-try", "prove-deploy", "prove-keys", "prove-reads", "harness"]) assert.doesNotMatch(read(`scripts/${proof}.mjs`), /rules-list|run build|pnpm build/, proof);
});
