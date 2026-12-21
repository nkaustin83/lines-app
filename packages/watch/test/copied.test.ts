import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const here = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8").replaceAll("\r\n", "\n");

test("the circuits are the workbench's own, word for word", async () => {
  const { COPIED, FROM, TO } = (await import(new URL("../copy.mjs", import.meta.url).href)) as { COPIED: string[]; FROM: URL; TO: URL };
  assert.ok(COPIED.length > 0);
  for (const name of COPIED) assert.equal(here(new URL(name, TO).href), here(new URL(name, FROM).href), `${name} differs: run node packages/watch/copy.mjs`);
});

test("the terminal framework is pinned to one version, and no install of Lines fetches its compiler", () => {
  assert.equal(JSON.parse(here("../package.json")).dependencies.tui, "0.5.3");
  const lock = here("../../../pnpm-lock.yaml");
  assert.match(lock, /^ {2}tui@0\.5\.3:$/m);
  // The one line that may name it is the override that leaves it out.
  assert.deepEqual(lock.split("\n").filter((line) => line.includes("scriptc")), ["  tui>scriptc: '-'"]);
});

test("only the two apps know the framework", () => {
  const files = readdirSync(new URL("../src/", import.meta.url), { recursive: true, encoding: "utf8" }).map((f) => f.replaceAll("\\", "/")).filter((f) => f.endsWith(".ts") && !["app.ts", "wall/app.ts"].includes(f));
  assert.ok(files.length > 15 && files.includes("stage.ts") && files.includes("race-page.ts"), files.join());
  // A type is gone by the time it runs, so it loads nothing.
  for (const file of files) assert.doesNotMatch(here(`../src/${file}`), /from "tui"|^(?!import type)import [^;]*app\.ts"/m, file);
});
