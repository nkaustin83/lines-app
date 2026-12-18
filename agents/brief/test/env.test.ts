// Nate's secrets sit in .env.real.local, which eve's dev server never loads. Asked of eve's own loader, with made-up values.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const agentDir = fileURLToPath(new URL("..", import.meta.url));
const eveDir = dirname(createRequire(import.meta.url).resolve("eve/package.json"));
const loader = pathToFileURL(join(eveDir, "dist/src/cli/dev/environment.js")).href;

/** What eve's dev server would hold, in a folder with these env files. */
function loadedFrom(files: Record<string, string>): Record<string, string | null> {
  const dir = mkdtempSync(join(tmpdir(), "lines-env-"));
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "made-up", dependencies: { eve: "1.19.0" } }));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  const code = `const m = await import(${JSON.stringify(loader)}); await m.loadDevelopmentEnvironmentFiles(${JSON.stringify(dir)});
    console.log(JSON.stringify(Object.fromEntries(["MADE_UP_SIGN_IN", "MADE_UP_SECRET"].map((k) => [k, process.env[k] ?? null]))));`;
  const env = { ...process.env };
  delete env.MADE_UP_SIGN_IN;
  delete env.MADE_UP_SECRET;
  return JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", code], { cwd: eveDir, encoding: "utf8", env }).trim());
}

test("eve's dev server loads .env.local, and never .env.real.local", () => {
  const got = loadedFrom({ ".env.local": "MADE_UP_SIGN_IN=sign-in\n", ".env.real.local": "MADE_UP_SECRET=secret\n" });
  assert.deepEqual(got, { MADE_UP_SIGN_IN: "sign-in", MADE_UP_SECRET: null });
});

test("the test above can fail: a secret put in .env.local is loaded", () => {
  assert.equal(loadedFrom({ ".env.local": "MADE_UP_SECRET=secret\n" }).MADE_UP_SECRET, "secret");
});

test("git ignores both env files", () => {
  for (const file of [".env.local", ".env.real.local"]) {
    assert.match(execFileSync("git", ["check-ignore", file], { cwd: agentDir, encoding: "utf8" }), /\.env/);
  }
});

test("one command reads .env.real.local, and nothing the agent runs names it", () => {
  const agent = join(agentDir, "agent");
  for (const file of readdirSync(agent, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts"))) {
    assert.doesNotMatch(readFileSync(join(agent, file), "utf8"), /env\.real/, file);
  }
  assert.deepEqual(readdirSync(join(agentDir, "scripts")).filter((f) => readFileSync(join(agentDir, "scripts", f), "utf8").includes('REAL_ENV = ".env.real.local"')), ["real.mjs"]);
});

test("the command names what is set, and never a value", async () => {
  const { namesIn } = await import(new URL("../scripts/real.mjs", import.meta.url).href);
  const got = namesIn("SLACK_BOT_TOKEN=made-up-secret\nLINES_OWNER=\nLINES_SPIKE=1\n");
  assert.deepEqual(got.set, ["SLACK_BOT_TOKEN"]);
  assert.deepEqual(got.unknown, ["LINES_SPIKE"]);
  assert.doesNotMatch(JSON.stringify(got), /made-up-secret/);
});
