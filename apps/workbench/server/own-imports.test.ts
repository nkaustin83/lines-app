// The server's files are built into the Brief. A fresh copy of Lines installs packages and agents, and not the workbench, so no package is
// found by its name from this folder there: what a file here needs of one is handed in, and a type is taken by its path. On Dec 20 the runs
// lane found a value taken by name, which stopped the Brief's tests in such a copy, and the engine a type, which stopped its type check.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

/** Every package a file names: not node's own, and not a file by its path. */
export const packagesIn = (text: string): string[] =>
  [...text.matchAll(/^[ \t]*(?:import|export)(?:[ \t]+type\b)?\s*(?:[\w$*{][\w$\s*{},]*?\bfrom\s*)?["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']/gm)].map((m) => (m[1] ?? m[2])!).filter((at) => !/^(node:|\.)/.test(at));

test("no file of the server takes anything from a package by its name, a type either", () => {
  const here = new URL("./", import.meta.url);
  const files = readdirSync(here, { recursive: true, encoding: "utf8" }).map((f) => f.replaceAll("\\", "/")).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
  assert.ok(files.includes("hosted.ts") && files.includes("setup/hosted-setup.ts"), files.join());
  assert.deepEqual(files.flatMap((f) => packagesIn(readFileSync(new URL(f, here), "utf8")).map((at) => `${f}: ${at}`)), []);
});

test("the look above finds each way of naming one, and nothing else", () => {
  for (const line of ['import { A, type B } from "@eve-lines/shapes";', 'import {\n  A,\n} from "zod";', 'import pg from "pg";', 'export { A } from "pg";', 'import "pg";', 'const a = await import("pg");', 'import type { A } from "@eve-lines/shapes";', 'import type {\n  A,\n} from "zod";', 'export type { A } from "pg";']) assert.equal(packagesIn(`// first\n${line}`).length, 1, line);
  for (const line of ['import { a } from "./asks.ts";', 'import type { Env } from "./sign-in.ts";', 'import { b } from "node:fs";', 'export type A = "from" | "pg";', 'export const q = () => ask(`select 1 from "lines_settings"`);']) assert.deepEqual(packagesIn(line), [], line);
});
