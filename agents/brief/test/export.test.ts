// The export beside each rule: a SKILL.md and an eve mount. Each is written by scripts/export-rules.mjs, and names the
// rule and nothing it says, so a changed word or a signed line never leaves one stale.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const at = (path: string) => new URL(`../${path}`, import.meta.url);
const { mount, skill } = await import(at("scripts/export-rules.mjs").href);
const folders = readdirSync(at("../../rules/"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const exported = folders.filter((id) => existsSync(at(`../../rules/${id}/SKILL.md`)));

test("each exported rule's files are the script's, word for word", () => {
  for (const id of exported) {
    assert.equal(readFileSync(at(`../../rules/${id}/SKILL.md`), "utf8"), skill(id), id);
    assert.equal(readFileSync(at(`../../rules/${id}/eve/${id.replace(/-/g, "_")}.ts`), "utf8"), mount(id), id);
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

test("the part of the mount that waits holds nothing of Node's: eve's build refuses it", () => {
  for (const file of ["tools/decide.ts", "lib/run.ts", "lib/card.ts"]) {
    const text = readFileSync(at(`mount/extension/${file}`), "utf8");
    assert.doesNotMatch(text, /^import (?!type )[^;]*"(?:node:|@eve-lines|ai\b|\.\.?\/(?:lib\/)?rule")/m, file);
  }
});
