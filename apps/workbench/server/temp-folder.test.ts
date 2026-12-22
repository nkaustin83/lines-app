// The folders the checks make in the machine's temp folder go when they are done with, and nothing else goes with them.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { test } from "node:test";

import { dropFolder, tempFolder } from "../test/temp-folder.ts";

test("a folder goes with all that is in it, and one beside it whose name starts the same stays", () => {
  const [one, other] = [tempFolder("lines-temp-test-"), tempFolder("lines-temp-test-")];
  mkdirSync(join(one, "assets"));
  writeFileSync(join(one, "assets", "page.js"), "made up");
  dropFolder(one);
  assert.deepEqual([existsSync(one), existsSync(other)], [false, true]);
  dropFolder(other);
  assert.equal(existsSync(other), false);
});

test("a folder not removed by then goes when the process ends, however it ends", () => {
  const helper = JSON.stringify(new URL("../test/temp-folder.ts", import.meta.url).href);
  for (const [ends, status] of [["", 0], ["process.exit(3);", 3], ['throw new Error("made up");', 1]] as const) {
    const code = `const { existsSync } = await import("node:fs"); const { tempFolder } = await import(${helper}); const at = tempFolder("lines-temp-test-"); console.log(JSON.stringify([at, existsSync(at)])); ${ends}`;
    const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8" });
    assert.equal(r.status, status, r.stderr);
    const [at, wasThere] = JSON.parse(r.stdout) as [string, boolean];
    assert.match(basename(at), /^lines-temp-test-/);
    assert.deepEqual([wasThere, existsSync(at)], [true, false], ends);
  }
});

test("a folder that cannot be removed fails nothing", () => {
  // No path holds this character, so the removal itself always throws.
  const never = "made\0up";
  assert.throws(() => rmSync(never, { recursive: true, force: true }));
  assert.doesNotThrow(() => dropFolder(never));
});
