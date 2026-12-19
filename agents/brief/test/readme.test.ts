// The README, held to the code: what it tells a stranger to run, set, and expect.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { APPS } from "../../../apps/workbench/src/hosted/application-words.ts";

const root = new URL("../../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const readme = read("README.md");

test("every command it gives is there to run", () => {
  const { scripts } = JSON.parse(read("agents/brief/package.json"));
  for (const [, name] of readme.matchAll(/pnpm --dir agents\/brief ([a-z:]+)/g)) assert.ok(scripts[name!], name);
  const bench = JSON.parse(read("apps/workbench/package.json")).scripts;
  for (const [, name] of readme.matchAll(/pnpm --dir apps\/workbench ([a-z:]+)/g)) assert.ok(name === "install" || bench[name!], name);
  for (const [, path] of readme.matchAll(/^node ([\w./-]+\.mjs)/gm)) assert.ok(existsSync(new URL(path!, root)), path);
  // Each `pnpm lines` command is one the command line runs, and one its help names.
  const cli = read("packages/cli/src/cli.ts");
  const said = [...readme.matchAll(/pnpm lines ([a-z]+)/g)].map((m) => m[1]!);
  assert.ok(said.length > 8);
  for (const word of said) assert.match(cli, new RegExp(word === "help" ? 'command === "help"' : `case "${word}":[\\s\\S]*^ {2}lines [^\\n]*\\b${word}\\b|^ {2}lines [^\\n]*\\b${word}\\b[\\s\\S]*case "${word}":`, "m"), word);
  // And each flag is its own, but for pnpm's and Vercel's.
  for (const [, flag] of readme.matchAll(/[ `]--([a-z-]+)/g)) if (!["dir", "cwd"].includes(flag!)) assert.match(cli, new RegExp(`^ {2}"?${flag}"?: \\{ type: `, "m"), flag);
  for (const [, path] of readme.matchAll(/`node ([\w./-]+\.mjs)/g)) assert.ok(existsSync(new URL(path!, root)), path);
});

test("it leaves each application's block to the page that gives it, and names each one the page has a button for", () => {
  // The page gives each application its block, with the address and the key in it. Written here too, one of the two would go stale.
  assert.equal(/\b(claude|codex) mcp\b/.exec(readme), null);
  for (const name of APPS.filter((app) => app.session).map((app) => app.name)) assert.ok(readme.includes(name), name);
});

test("every file it links to is there", () => {
  for (const [, path] of readme.matchAll(/\]\((?!https?:|#)([^)]+)\)/g)) assert.ok(existsSync(new URL(path!, root)), path);
  for (const [, path] of readme.matchAll(/src(?:set)?="([^"]+)"/g)) assert.ok(existsSync(new URL(path!, root)), path);
});

test("it goes in the order a stranger walks it", () => {
  const steps = ["pnpm install", "pnpm lines init", "pnpm lines setup", "/admin`", "pnpm lines new", "pnpm lines accept", "pnpm lines race", "pnpm lines sign", "## 6. Run the Brief", "pnpm lines reopen", "pnpm lines status", "### 7. Use your rules in your coding agent"].map((step) => readme.indexOf(step));
  assert.ok(steps.every((at) => at > 0), String(steps));
  assert.deepEqual(steps, steps.toSorted((a, b) => a - b));
});

test("its numbers, and its two variables for the morning, are the code's", () => {
  const brief = read("agents/brief/agent/schedules/morning-brief.ts");
  assert.match(brief, /cron: "0 8 /);
  for (const name of ["LINES_MORNING", "LINES_ZONE"]) assert.ok(readme.includes(`\`${name}\``) && new RegExp(`^${name}=$`, "m").test(read("agents/brief/.env.example")), name);
  assert.match(readme, /After 3 undos in a rule's last 20/);
});

test("what it says of your own keys holds: one channel, one repo, and no model key", () => {
  const example = read("agents/brief/.env.example");
  for (const name of ["LINES_BRIEF_CHANNEL", "LINES_REPO"]) assert.match(example, new RegExp(`^${name}=$`, "m"));
  assert.doesNotMatch(example, /^AI_GATEWAY_API_KEY/m, "the Brief needs no model key");
  assert.match(read("agents/brief/agent/agent.ts"), /model: "[a-z]+\/[\w.-]+"/, "a model named by its id goes through the project's own Gateway");
  assert.equal(JSON.parse(read("agents/brief/mount/package.json")).private, true, "the repo's copy stays private: a publish goes only through pack-mount.mjs --to-publish");
  assert.match(readme, /pnpm add @eve-lines\/eve/);
  assert.doesNotMatch(readme, /[Nn]ot on npm/);
});
