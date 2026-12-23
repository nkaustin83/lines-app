// The export beside each rule: a SKILL.md and an eve mount. Each is written by scripts/export-rules.mjs, and names the
// rule and nothing it says, so a changed word or a signed line never leaves one stale.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { giveYes, ownerChange, readRuleset } from "@eve-lines/rules";
import { diskRepo } from "@eve-lines/rules/disk";

import { tempFolder } from "./temp.ts";

const at = (path: string) => new URL(`../${path}`, import.meta.url);
const { asTheyCame, exportOf, mount, notMounted, skill } = await import(at("scripts/export-rules.mjs").href);
const folders = readdirSync(at("../../rules/"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const exported = folders.filter((id) => existsSync(at(`../../rules/${id}/SKILL.md`)));

test("each exported rule's files are the script's, word for word", () => {
  for (const id of exported) {
    assert.equal(readFileSync(at(`../../rules/${id}/SKILL.md`), "utf8"), skill(id), id);
    assert.equal(readFileSync(at(`../../rules/${id}/eve/${id.replace(/-/g, "_")}.ts`), "utf8"), mount(id), id);
  }
});

/** A made-up copy of Lines in a folder of its own: its rules all drafts, and its owner, or no one. */
function copyOf(owner: string | null, rules: Record<string, object>): string {
  const root = tempFolder("lines-export-");
  const put = (path: string, value: unknown) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), `${JSON.stringify(value, null, 2)}\n`);
  };
  put("config/owner.json", { github: owner });
  put("rules/lists.json", { kind: "lines-lists", version: 1, about: "Made up.", projects: ["shop"], workflows: ["new-issues"], types: ["label"] });
  put("rules/brief.json", { kind: "lines-brief", version: 1, project: "shop", workflow: "new-issues" });
  for (const [id, more] of Object.entries(rules)) {
    put(`rules/${id}/rule.json`, {
      kind: "lines-rule", version: 1, id, question: `Made up: what is ${id}?`, options: ["big", "small"].map((o) => ({ id: o, sentence: `It is ${o}.` })),
      wayOut: null, floor: "ask", undo: true, outsideEffect: false, askOnly: [], draftedBy: "made-up-person", acceptedBy: null, acceptedAt: null, ...more,
    });
    put(`rules/${id}/labels.json`, { kind: "lines-rule-labels", version: 1, project: "shop", workflow: "new-issues", type: "label", tags: [] });
  }
  return root;
}
const FLAG = { form: "flag", options: [{ id: "yes", sentence: "It is." }, { id: "no", sentence: "It is not." }] };
const RATE = { form: "rate", options: ["low", "middle", "high"].map((id) => ({ id, sentence: `It is ${id}.` })) };

/** The owner's yes to each, the way every yes is given, written to the copy. */
async function accept(root: string, by: string, ...ids: string[]) {
  for (const id of ids) {
    const repo = diskRepo(root);
    const { files, at: mark } = await repo.read();
    const words = (await readRuleset(files)).rules.find((r) => r.id === id)!.words;
    const yes = await giveYes(files, { kind: "accept", rule: id, words }, { by, at: "2026-12-22T09:00:00-06:00" });
    assert.ok(yes.ok, yes.ok ? "" : yes.why);
    await repo.write(yes, mark);
  }
}
/** What lines init writes, once its new owner has typed their name. */
async function init(root: string, github: string) {
  const repo = diskRepo(root);
  const { files, at: mark } = await repo.read();
  const change = await ownerChange(files, { github }, { replace: true });
  assert.ok(change.ok, change.ok ? "" : change.why);
  await repo.write(change, mark);
}
/** The command itself, on a copy. */
const run = (root: string) => {
  const ran = spawnSync(process.execPath, [fileURLToPath(at("scripts/export-rules.mjs")), root], { encoding: "utf8", timeout: 30_000 });
  return { status: ran.status, said: ran.stdout.trim().split(/\r?\n/).filter(Boolean), stopped: ran.stderr.trim() };
};
/** Every file in a copy, and what is in it. */
const whole = (root: string) =>
  readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name)).sort().map((path) => [path, readFileSync(path, "utf8")]);
const ids = (of: { exported: { id: string }[] }) => of.exported.map((r) => r.id);

test("only a Sort is exported: a Flag or a Rate is refused in plain words, and so is a Sort whose file says its type", async () => {
  const root = copyOf("made-up-owner", { plain: {}, "a-flag": FLAG, "a-rate": RATE, "says-sort": {}, "draft-flag": FLAG });
  await accept(root, "made-up-owner", "plain", "a-flag", "a-rate", "says-sort");
  // Whatever writes a rule leaves a Sort's type out, so only a file written by hand says it.
  const byHand = join(root, "rules/says-sort/rule.json");
  writeFileSync(byHand, JSON.stringify({ ...JSON.parse(readFileSync(byHand, "utf8")), form: "sort" }));
  const { left, ...made } = await exportOf(root);
  assert.deepEqual(ids(made), ["plain"]);
  assert.equal(left.length, 4);
  assert.match(left.find((w: string) => w.startsWith("a-flag")), /^a-flag is a Flag\. Only a Sort can be mounted in another agent today: .*ask it over MCP\.$/);
  assert.match(left.find((w: string) => w.startsWith("a-rate")), /^a-rate is a Rate\./);
  assert.match(left.find((w: string) => w.startsWith("says-sort")), /^says-sort is a Sort, and its rule\.json says so in "form"\./);
  assert.match(left.find((w: string) => w.startsWith("draft-flag")), /^draft-flag is a Flag\./, "accepting it would not help, so it is not told to");
  assert.equal(readFileSync(byHand, "utf8").includes('"form"'), true, "the file its owner accepted is not touched");
});

test("the first owner's own copy exports each Sort they accepted, and says why a draft is left out, by the command itself", async () => {
  const root = copyOf("made-up-owner", { size: {}, "made-up-kind": {}, later: {} });
  await accept(root, "made-up-owner", "size", "made-up-kind");
  assert.deepEqual(run(root), { status: 0, stopped: "", said: ["Not exported: later is a draft. Accept it first, then run this again.", "rules/made-up-kind: SKILL.md, eve/made_up_kind.ts", "rules/size: SKILL.md, eve/size.ts"] });
  assert.equal(readFileSync(join(root, "rules/size/SKILL.md"), "utf8"), skill("size"));
  assert.equal(readFileSync(join(root, "rules/made-up-kind/eve/made_up_kind.ts"), "utf8"), mount("made-up-kind"));
  assert.deepEqual(readdirSync(join(root, "rules/later")).sort(), ["labels.json", "rule.json"], "nothing is written for a draft");
});

test("after lines init with another name, each Sort that came is a draft to its new owner, in words, and nothing is written until they accept one", async () => {
  const came = ["area", "has-proof", "priority", "type"];
  const root = copyOf("made-up-owner", Object.fromEntries(came.map((id) => [id, {}])));
  await accept(root, "made-up-owner", ...came);
  assert.deepEqual(ids(await exportOf(root)), came, "to the first owner they are all accepted");
  await init(root, "a-stranger");
  const before = whole(root);
  const first = run(root);
  assert.deepEqual(first, { status: 0, stopped: "", said: came.map((id) => `Not exported: ${id} is a draft to you: made-up-owner accepted it, and you have not. Accept it first, then run this again.`) });
  assert.deepEqual(whole(root), before, "nothing is written, and each file still says who accepted it first");

  await accept(root, "a-stranger", "type");
  const second = run(root);
  assert.deepEqual([second.status, second.said.at(-1), second.said.length], [0, "rules/type: SKILL.md, eve/type.ts", 4]);
  assert.deepEqual(readdirSync(join(root, "rules/type")).sort(), ["SKILL.md", "eve", "labels.json", "rule.json"]);
  assert.deepEqual(readdirSync(join(root, "rules/area")).sort(), ["labels.json", "rule.json"]);
});

test("in a copy no one owns yet, as the public one is, each Sort is taken as it came, and the package's own proof mounts the same ones in any copy", async () => {
  const root = copyOf("made-up-owner", { size: {}, kind: {}, "a-flag": FLAG, later: {} });
  await accept(root, "made-up-owner", "size", "kind", "a-flag");
  const proved = () => asTheyCame(join(root, "rules"));
  assert.deepEqual(proved(), ["kind", "size"]);
  writeFileSync(join(root, "config/owner.json"), JSON.stringify({ github: null }));
  assert.deepEqual(ids(await exportOf(root)), ["kind", "size"]);
  await init(root, "a-stranger");
  assert.deepEqual([ids(await exportOf(root)), proved()], [[], ["kind", "size"]]);
});

test("a rule whose words changed since its owner accepted it is a draft again, and is not exported", async () => {
  const root = copyOf("made-up-owner", { size: {} });
  await accept(root, "made-up-owner", "size");
  const path = join(root, "rules/size/rule.json");
  writeFileSync(path, readFileSync(path, "utf8").replace("Made up: what is size?", "Made up: now what is size?"));
  assert.deepEqual(await exportOf(root), { exported: [], left: ["size is a draft: its words changed since you accepted it. Accept it again, then run this again."] });
});

test("where the owner, their yeses, or a rule cannot be read, it says so, and never takes a rule as accepted", async () => {
  for (const path of ["config/owner.json", "rules/yeses.json"]) {
    const root = copyOf("made-up-owner", { size: {} });
    await accept(root, "made-up-owner", "size");
    writeFileSync(join(root, path), "{ half a file");
    const before = whole(root);
    assert.deepEqual(run(root), { status: 1, said: [], stopped: `Nothing was exported. ${path} cannot be read, so whose yes counts here is not known.` });
    assert.deepEqual(whole(root), before);
  }
  const root = copyOf("made-up-owner", { size: {}, broken: {} });
  await accept(root, "made-up-owner", "size", "broken");
  writeFileSync(join(root, "rules/broken/rule.json"), "{ half a file");
  const { left, ...made } = await exportOf(root);
  assert.deepEqual([ids(made), left], [["size"], ["broken: It cannot be read: it does not fit its shape."]]);
});

test("no Sort in rules/ says its type, which the mount on npm would refuse, and no Flag or Rate has been exported", () => {
  for (const id of folders) {
    const { form } = JSON.parse(readFileSync(at(`../../rules/${id}/rule.json`), "utf8"));
    assert.notEqual(form, "sort", id);
    if (form !== undefined) assert.ok(notMounted({ id, form }) !== null && !exported.includes(id), id);
  }
});

test("a SKILL.md says the package is on npm, and the repo's copy stays private, so it is published only through pack-mount.mjs --to-publish", () => {
  const pack = JSON.parse(readFileSync(at("mount/package.json"), "utf8"));
  assert.equal(pack.private, true, "publishing is Nate's word alone");
  assert.equal(pack.name, "@eve-lines/eve");
  // Nate published 0.1.0 from the --to-publish copy, Dec 12: a scoped package npm publishes for anyone. 0.1.1 adds the links
  // back to the public copy, by his order of Dec 16, A5; he publishes it.
  assert.deepEqual([pack.version, pack.publishConfig], ["0.1.1", { access: "public" }]);
  assert.equal(pack.homepage, "https://www.p-lines.co");
  assert.deepEqual(pack.repository, { type: "git", url: "git+https://github.com/nkaustin83/lines-app.git", directory: "agents/brief/mount" });
  assert.deepEqual(pack.bugs, { url: "https://github.com/nkaustin83/lines-app/issues" });
  for (const id of exported) assert.match(skill(id), /`@eve-lines\/eve` is on npm, 0\.1\.0 or later\./);
  // For who copies a rule.json by hand, and never runs the export: the package takes any rule that names someone.
  assert.match(skill("size"), /^- If `acceptedBy` in `rule\.json` does not name the person you are working for, show them the question and every option first, and go on only once they say yes\.$/m);
});

test("the mount is built on the Brief's own eve, and asks for the ai that eve needs", () => {
  const { dependencies, devDependencies } = JSON.parse(readFileSync(at("mount/package.json"), "utf8"));
  const eve = JSON.parse(readFileSync(at("node_modules/eve/package.json"), "utf8"));
  assert.deepEqual([devDependencies.eve, dependencies.ai], [eve.version, eve.peerDependencies.ai]);
});

test("what the README says to a build that stops on ai holds to the range the Brief's own eve asks for", () => {
  const readme = readFileSync(at("../../README.md"), "utf8");
  const needs = /^\^(\d+)\.(\d+)\.(\d+)$/.exec(JSON.parse(readFileSync(at("node_modules/eve/package.json"), "utf8")).peerDependencies.ai)!.slice(1).map(Number);
  assert.ok(readme.includes(`EVE asks for \`ai\` ${needs.join(".")} or later`));
  const add = /Run `pnpm add ai@(\d+)\.(\d+)\.(\d+)`, or a later (\d+), and build again\./.exec(readme)!.slice(1).map(Number);
  assert.deepEqual([add[0], add[3]], [needs[0], needs[0]]);
  assert.ok(add[1] > needs[1] || (add[1] === needs[1] && add[2] >= needs[2]), "the version it names is one this eve takes");
});

test("the README's steps are the export's: the command, where each file goes, and the tool, for a plain name and for one with a dash", () => {
  const readme = readFileSync(at("../../README.md"), "utf8");
  assert.ok(existsSync(at("scripts/export-rules.mjs")) && /^node agents\/brief\/scripts\/export-rules\.mjs$/m.test(readme));
  assert.ok(mount("size").includes("Copy this to agent/extensions/size.ts") && mount("size").includes('"../lib/rules/size/rule.json"'));
  for (const [id, names] of Object.entries({
    size: ["agent/lib/rules/size/rule.json", "eve/size.ts", "agent/extensions/size.ts", "size__decide"],
    "made-up-size": ["agent/lib/rules/made-up-size/rule.json", "eve/made_up_size.ts", "made_up_size__decide"],
  })) for (const named of names) assert.ok(readme.includes(`\`${named}\``) && skill(id).includes(`\`${named}\``), named);
});

test("the part of the mount that waits holds nothing of Node's: eve's build refuses it", () => {
  for (const file of ["tools/decide.ts", "lib/run.ts", "lib/card.ts"]) {
    const text = readFileSync(at(`mount/extension/${file}`), "utf8");
    assert.doesNotMatch(text, /^import (?!type )[^;]*"(?:node:|@eve-lines|ai\b|\.\.?\/(?:lib\/)?rule")/m, file);
  }
});
