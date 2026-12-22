// The tests' own folders go when their process ends, and nothing beside them does. Each is made in a process of its own, whose
// temp folder is one of this test's.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { tempDir } from "./temp.ts";

const BESIDE = "lines-made-abc123";
/** A process makes two folders with a file in each, does `then`, and ends: how it ended, and what is left where it made them. */
function ends(then: string) {
  const at = tempDir("lines-temp-");
  // Someone else's, with a name of the same pattern.
  mkdirSync(join(at, BESIDE));
  const code = `
    import { writeFileSync } from "node:fs";
    import { join } from "node:path";
    const { tempDir } = await import(${JSON.stringify(new URL("./temp.ts", import.meta.url).href)});
    const [dir, next] = [tempDir("lines-made-"), tempDir("lines-made-")];
    for (const d of [dir, next]) writeFileSync(join(d, "tickets.json"), "{}");
    console.log(dir, next);
    ${then}`;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { env: { ...process.env, TMPDIR: at, TEMP: at, TMP: at }, encoding: "utf8" });
  assert.equal(r.stdout.split("lines-made-").length, 3, `it made both of its folders: ${r.stderr}`);
  return { status: r.status, left: readdirSync(at) };
}

test("a test's folders go when its process ends, and one beside them with a name like theirs stays", () => {
  assert.deepEqual(ends(""), { status: 0, left: [BESIDE] });
});

test("planted: they go when it fails too, and it still fails", () => {
  assert.deepEqual(ends(`throw new Error("made up");`), { status: 1, left: [BESIDE] });
});

test("planted: one that cannot be removed is let go, with no failure, and the next one still goes", () => {
  // Windows removes no folder a process stands in. Elsewhere it goes like any other.
  const { status, left } = ends("process.chdir(dir);");
  assert.equal(status, 0);
  assert.ok(left.includes(BESIDE));
  assert.equal(left.length, process.platform === "win32" ? 2 : 1);
});
