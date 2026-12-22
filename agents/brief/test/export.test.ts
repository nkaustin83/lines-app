// The export beside each rule: a SKILL.md and an eve mount. Each is written by scripts/export-rules.mjs, and names the
// rule and nothing it says, so a changed word or a signed line never leaves one stale.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { tempFolder } from "./temp.ts";

const at = (path: string) => new URL(`../${path}`, import.meta.url);
const { exported: exports, mount, notMounted, refused, skill } = await import(at("scripts/export-rules.mjs").href);
const folders = readdirSync(at("../../rules/"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const exported = folders.filter((id) => existsSync(at(`../../rules/${id}/SKILL.md`)));

test("each exported rule's files are the script's, word for word", () => {
  for (const id of exported) {
    assert.equal(readFileSync(at(`../../rules/${id}/SKILL.md`), "utf8"), skill(id), id);
    assert.equal(readFileSync(at(`../../rules/${id}/eve/${id.replace(/-/g, "_")}.ts`), "utf8"), mount(id), id);
  }
});

test("only a Sort is exported: a Flag or a Rate is refused in plain words, and so is a Sort whose file says its type", () => {
  const dir = tempFolder("lines-export-");
  const rule = (id: string, more: object) => {
    mkdirSync(join(dir, id));
    writeFileSync(join(dir, id, "rule.json"), JSON.stringify({ id, acceptedBy: "someone", ...more }));
  };
  rule("plain", {});
  rule("a-flag", { form: "flag" });
  rule("a-rate", { form: "rate" });
  rule("says-sort", { form: "sort" });
  rule("a-draft", { form: "flag", acceptedBy: null });
  assert.deepEqual(exports(dir).map((r: { id: string }) => r.id), ["plain"]);
  const whys = refused(dir) as string[];
  assert.equal(whys.length, 3, "a draft is not an accepted rule, so nothing is said of it");
  assert.match(whys.find((w) => w.startsWith("a-flag"))!, /^a-flag is a Flag\. Only a Sort can be mounted in another agent today: .*ask it over MCP\.$/);
  assert.match(whys.find((w) => w.startsWith("a-rate"))!, /^a-rate is a Rate\./);
  assert.match(whys.find((w) => w.startsWith("says-sort"))!, /^says-sort is a Sort, and its rule\.json says so in "form"\./);
  assert.equal(readFileSync(join(dir, "says-sort", "rule.json"), "utf8").includes('"form"'), true, "the file its owner accepted is not touched");
});

test("the command says each rule it leaves out, and why: a draft too, so no one who runs it a step early meets silence", () => {
  // The script finds rules/ from where it stands, so a copy of it in a folder of its own reads made-up rules and writes beside them.
  const dir = realpathSync(tempFolder("lines-export-"));
  const script = join(dir, "agents/brief/scripts/export-rules.mjs");
  cpSync(at("scripts/export-rules.mjs"), script);
  for (const [id, more] of Object.entries({ plain: { acceptedBy: "someone" }, size: { acceptedBy: null }, "a-flag": { form: "flag", acceptedBy: null } })) {
    mkdirSync(join(dir, "rules", id), { recursive: true });
    writeFileSync(join(dir, "rules", id, "rule.json"), JSON.stringify({ id, ...more }));
  }
  const ran = spawnSync(process.execPath, [script], { encoding: "utf8", timeout: 30_000 });
  assert.equal(ran.status, 0, ran.stderr);
  const said = ran.stdout.trim().split("\n");
  assert.equal(said.length, 3, ran.stdout);
  assert.ok(said.includes("Not exported: size is a draft. Accept it first, then run this again."), ran.stdout);
  assert.ok(said.some((line) => /^Not exported: a-flag is a Flag\. Only a Sort can be mounted/.test(line)), "accepting it would not help, so it is not told to");
  assert.ok(said.includes("rules/plain: SKILL.md, eve/plain.ts"), ran.stdout);
  assert.deepEqual(readdirSync(join(dir, "rules/size")), ["rule.json"], "nothing is written for a draft");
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
});

test("the mount is built on the Brief's own eve, and asks for the ai that eve needs", () => {
  const { dependencies, devDependencies } = JSON.parse(readFileSync(at("mount/package.json"), "utf8"));
  const eve = JSON.parse(readFileSync(at("node_modules/eve/package.json"), "utf8"));
  assert.deepEqual([devDependencies.eve, dependencies.ai], [eve.version, eve.peerDependencies.ai]);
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
