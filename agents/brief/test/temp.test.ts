// The folders the Brief's tests and proofs make in the machine's temp folder go when their process ends, and nothing else does.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { tempFolder } from "./temp.ts";

const here = (path: string) => new URL(path, import.meta.url).href;
/** Runs `code` as a script of this name, in a process whose temp folder is `temp`: how it ended, and the folder it printed. */
function run(temp: string, name: string, code: string) {
  const script = join(temp, name);
  writeFileSync(script, code);
  const { status, stdout, stderr } = spawnSync(process.execPath, [script], { env: { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp }, encoding: "utf8" });
  return { status, dir: stdout.trim(), stderr };
}
const MAKES = `import { mkdirSync, writeFileSync } from "node:fs";
import { tempFolder } from ${JSON.stringify(here("./temp.ts"))};
const dir = tempFolder("lines-made-up-");
mkdirSync(dir + "/in/it", { recursive: true });
writeFileSync(dir + "/in/it/file.txt", "made up");
console.log(dir);
`;

test("a folder goes when its process ends, however it ends, and one beside it with the same start to its name stays", () => {
  const temp = tempFolder("lines-temp-");
  const beside = join(temp, "lines-made-up-beside");
  mkdirSync(beside);
  for (const [how, more, status] of [["it ends", "", 0], ["it stops itself", "process.exit(1);", 1], ["it breaks off", 'throw new Error("made up");', 1]] as const) {
    const ran = run(temp, "made-up.mjs", MAKES + more);
    assert.equal(ran.status, status, `${how}: ${ran.stderr}`);
    assert.equal(dirname(ran.dir), temp, how);
    assert.equal(existsSync(ran.dir), false, how);
    assert.ok(existsSync(beside), how);
  }
});

test("a folder that will not go fails nothing", () => {
  // Windows holds the folder a process stands in, so there it stays. Elsewhere it goes.
  const ran = run(tempFolder("lines-temp-"), "made-up.mjs", `${MAKES}process.chdir(dir);`);
  assert.equal(ran.status, 0, ran.stderr);
  assert.equal(existsSync(ran.dir), process.platform === "win32");
});

test("a proof's folder goes, and what anything else keeps there for a person stays, but for an empty one", () => {
  const temp = tempFolder("lines-temp-");
  const asks = `import { writeFileSync } from "node:fs";\nimport { work } from ${JSON.stringify(here("../scripts/harness.mjs"))};\nconsole.log(work);\n`;
  const picture = 'writeFileSync(work + "/picture.txt", "made up");\n';
  const [proof, stage, empty] = [run(temp, "prove-made-up.mjs", asks + picture), run(temp, "made-up-stage.mjs", asks + picture), run(temp, "made-up-stage.mjs", asks)];
  assert.deepEqual([proof.status, stage.status, empty.status], [0, 0, 0], proof.stderr + stage.stderr + empty.stderr);
  assert.deepEqual([proof.dir, stage.dir, empty.dir].map((dir) => [dirname(dir), existsSync(dir)]), [[temp, false], [temp, true], [temp, false]]);
});

test("no test or script of the Brief's makes a temp folder any other way", () => {
  const brief = fileURLToPath(new URL("../", import.meta.url));
  const makes = ["scripts", "test"].flatMap((folder) => readdirSync(join(brief, folder)).map((file) => `${folder}/${file}`)).filter((file) => /\.(ts|mjs)$/.test(file) && /\bmkdtemp[S(]/.test(readFileSync(join(brief, file), "utf8")));
  assert.deepEqual(makes, ["test/temp.ts"]);
});
