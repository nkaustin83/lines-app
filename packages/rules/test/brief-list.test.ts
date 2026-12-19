// The Brief's list, as the app's build and `lines brief` write it: from rules/ alone, and not at all where rules/ cannot be read. And
// the promise of Dec 19, by the orchestrator's call: every rule file a public version of Lines ever wrote still reads, since an update
// leaves a person's rules/ as it is.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";

import { listForBuild } from "../src/disk.ts";
import { briefListOf, briefRulesSource, GENERATED, readRuleset, RepoError, type Files } from "../src/index.ts";

const OLD = new URL("./old-shapes/", import.meta.url);
const old = (name: string): Files => JSON.parse(readFileSync(new URL(name, OLD), "utf8")).files;
const THREE = old("2026-12-19-f03a62d.json");
const temps: string[] = [];
after(() => temps.forEach((t) => rmSync(t, { recursive: true, force: true, maxRetries: 5 })));
function copyOf(files: Files): { root: string; list: () => string } {
  const root = mkdtempSync(join(tmpdir(), "lines-list-"));
  temps.push(root);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return { root, list: () => readFileSync(join(root, GENERATED), "utf8") };
}
const without = (files: Files, ...gone: string[]): Files => Object.fromEntries(Object.entries(files).filter(([p]) => !gone.some((g) => p.startsWith(g))));

test("every old shape still reads: each rule is what its owner left it, with no problem", async () => {
  const left: Record<string, Record<string, string>> = {
    "2026-12-11-6add65e.json": { area: "accepted, off", priority: "accepted", "shop-size": "draft", type: "signed" },
    "2026-12-18-11b5f01.json": { area: "accepted, off", priority: "accepted", "shop-size": "accepted", type: "signed" },
    "2026-12-19-f03a62d.json": { "how-soon": "accepted", "our-bug": "signed", type: "accepted" },
  };
  assert.deepEqual(readdirSync(OLD).sort(), Object.keys(left), "a sample is added for a new shape, and none is taken away");
  for (const [name, states] of Object.entries(left)) {
    const set = await readRuleset(old(name));
    assert.deepEqual(set.problems, [], name);
    assert.equal(set.owner, "made-up-owner", name);
    assert.deepEqual(Object.fromEntries(set.rules.map((r) => [r.id, `${r.state}${r.off ? ", off" : ""}`])), states, name);
    assert.ok((await briefListOf(old(name))).ok, name);
  }
});

test("a stale list is written again, as a yes writes it, and a current one is left alone", async () => {
  const source = await briefRulesSource(THREE);
  for (const was of [undefined, "stale\n", "<<<<<<< HEAD\nexport const briefRules: readonly string[] = [nonsense];\n"]) {
    const c = copyOf(was === undefined ? THREE : { ...THREE, [GENERATED]: was });
    assert.deepEqual(await listForBuild(c.root), { wrote: true, runs: ["type", "how-soon"], asked: ["our-bug"], was: null }, String(was));
    assert.equal(c.list(), source);
    assert.deepEqual(await listForBuild(c.root), { wrote: false, runs: ["type", "how-soon"], asked: ["our-bug"], was: { runs: ["type", "how-soon"] } });
  }
  // The same list, as git on Windows may leave it, is current.
  const windows = copyOf({ ...THREE, [GENERATED]: source.replaceAll("\n", "\r\n") });
  assert.equal((await listForBuild(windows.root)).wrote, false);
});

test("the list of a copy with no owner never outlives its owner: what an update could leave is written again", async () => {
  const nobodys = await briefRulesSource({ ...THREE, "config/owner.json": JSON.stringify({ github: null }) });
  assert.match(nobodys, /rulesOwner: string \| null = null/);
  const c = copyOf({ ...THREE, [GENERATED]: nobodys });
  assert.equal((await listForBuild(c.root)).wrote, true);
  assert.match(c.list(), /rulesOwner: string \| null = "made-up-owner"/);
});

test("a copy with no rule accepted builds, with an empty list", async () => {
  const c = copyOf(without(THREE, "rules/type/", "rules/our-bug/", "rules/how-soon/", "rules/yeses.json"));
  assert.deepEqual(await listForBuild(c.root), { wrote: true, runs: [], asked: [], was: null });
});

test("where rules/ cannot be read there is no list: the file is named, and nothing is written", async () => {
  const broken = (path: string, text = `<<<<<<< HEAD\n${THREE[path]}`): Files => ({ ...THREE, [path]: text });
  const cases: [string, Files, string[]][] = [
    ["no rules/ and no config/, as a host that leaves out what is above the app's folder", {}, ["config/owner.json", "rules/brief.json", "rules/lists.json"]],
    ["no rules/", without(THREE, "rules/"), ["rules/brief.json", "rules/lists.json"]],
    ["no owner's file", without(THREE, "config/"), ["config/owner.json"]],
    ["an accepted rule with no labels", without(THREE, "rules/how-soon/labels.json"), ["rules/how-soon/labels.json"]],
    ["a rule under another's name", broken("rules/type/rule.json", THREE["rules/how-soon/rule.json"]), ["rules/type/rule.json"]],
    ...["config/owner.json", "rules/yeses.json", "rules/lists.json", "rules/brief.json", "rules/type/rule.json", "rules/how-soon/labels.json", "rules/our-bug/lines.json"].map((p): [string, Files, string[]] => [`a conflict left in ${p}`, broken(p), [p]]),
    ["a yeses file from a later Lines", broken("rules/yeses.json", JSON.stringify({ kind: "lines-yeses", version: 99, yeses: [] })), ["rules/yeses.json"]],
  ];
  for (const [what, files, named] of cases) {
    const got = await briefListOf(files);
    assert.ok(!got.ok, what);
    assert.deepEqual([...got.unread].sort(), named, what);
    const c = copyOf({ ...files, [GENERATED]: "as it was\n" });
    await assert.rejects(listForBuild(c.root), (e: Error) => e instanceof RepoError && named.every((n) => e.message.includes(n)), what);
    assert.equal(c.list(), "as it was\n", what);
  }
});
