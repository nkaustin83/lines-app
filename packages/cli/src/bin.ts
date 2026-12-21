#!/usr/bin/env node
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";

import { runCli } from "./cli.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
// Keys of the owner's own, in a file git never holds. One already set stands.
if (existsSync(join(root, ".env.local"))) process.loadEnvFile(join(root, ".env.local"));

// Each line typed, kept until it is asked for: an answer piped in all at once still reaches each question.
const lines: string[] = [];
let waiting: ((line: string | null) => void) | null = null;
let ended = false;
let hidden = false;
let reader: ReturnType<typeof createInterface> | null = null;
function read(): Promise<string | null> {
  // What is typed is shown as it is typed, but for what is hidden.
  const shown = new Writable({ write: (chunk, _encoding, next) => (hidden || process.stdout.write(chunk), next()) });
  reader ??= createInterface({ input: process.stdin, output: shown, terminal: process.stdin.isTTY === true, historySize: 0 })
    .on("line", (line) => {
      const answer = waiting;
      waiting = null;
      if (answer === null) lines.push(line);
      else answer(line);
    })
    .on("close", () => {
      ended = true;
      waiting?.(null);
    });
  const next = lines.shift();
  if (next !== undefined) return Promise.resolve(next);
  return ended ? Promise.resolve(null) : new Promise((done) => (waiting = done));
}

process.exitCode = await runCli(process.argv.slice(2), {
  root,
  env: process.env,
  // LINES_SPIKE is for tests alone, on stand-ins.
  person: process.stdin.isTTY === true || process.env.LINES_SPIKE === "1",
  screen: process.stdout.isTTY === true && process.env.TERM !== "dumb",
  say: (line) => console.log(line),
  ask: async (question, how) => {
    process.stdout.write(`${question} `);
    hidden = how?.hidden === true;
    const said = await read();
    if (hidden || !process.stdin.isTTY) process.stdout.write("\n");
    hidden = false;
    return said;
  },
  now: () => new Date(),
});
(reader as ReturnType<typeof createInterface> | null)?.close();
