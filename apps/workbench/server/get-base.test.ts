// The base, fetched where its copy is not there, as Vercel's build does. The base is a stand-in: a git repo on this machine,
// made from the copy here, so nothing is asked of the web.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const bench = fileURLToPath(new URL("..", import.meta.url));
const { getBase } = (await import(new URL("../scripts/get-base.mjs", import.meta.url).href)) as { getBase(bench: string, say?: (line: string) => void): Promise<"here" | "got" | "nowhere"> };
const COPY = join(bench, "wxbase");
type Lock = { base: { commit: string; from?: string; release?: string; packages: Record<string, string> }; files: Record<string, string> };
const REAL = JSON.parse(readFileSync(join(COPY, "wxbase.lock.json"), "utf8")) as Lock;
// A fresh clone has no copy to make a stand-in of. A lane's worktree always has one.
const skip = existsSync(join(COPY, "packages")) ? false : "no copy of the base here to make a stand-in of";

let dir = "";
let repo = "";
let commit = "";
const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=A test", "-c", "user.email=test@example.com", "-c", "core.autocrlf=false", "-c", "commit.gpgsign=false", ...args], { cwd: repo, encoding: "utf8" }).trim();
const put = (root: string, path: string, bytes: Buffer | string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), bytes);
};
before(() => {
  if (skip) return;
  dir = mkdtempSync(join(tmpdir(), "lines-base-"));
  repo = join(dir, "wxbase.git");
  mkdirSync(repo);
  for (const f of Object.keys(REAL.files)) if (/^packages\/|^tsconfig\.base\.json$|^LICENSE$/.test(f)) put(repo, f, readFileSync(join(COPY, f)));
  put(repo, "tools/base/check-copy.mjs", readFileSync(join(COPY, "check.mjs")));
  put(repo, "pnpm-workspace.yaml", "packages:\n  - packages/*\n");
  git("init", "-q");
  git("add", "-A");
  git("commit", "-q", "-m", "A stand-in for the base");
  commit = git("rev-parse", "HEAD");
});
after(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

/** A workbench as a clone has it: the pull script, and the lock alone. */
const clone = (change: (lock: Lock) => void = () => {}) => {
  const at = mkdtempSync(join(dir, "clone-"));
  mkdirSync(join(at, "tools"));
  cpSync(join(bench, "tools", "pull.mjs"), join(at, "tools", "pull.mjs"));
  const lock: Lock = structuredClone(REAL);
  lock.base = { ...lock.base, commit, from: repo };
  change(lock);
  const text = `${JSON.stringify(lock, null, 2)}\n`;
  put(at, "wxbase/wxbase.lock.json", text);
  return { at, text, left: () => readdirSync(join(at, "wxbase")) };
};

test("with no copy here, the base is fetched at the lock's commit, and every file is the lock's", { skip }, async () => {
  const { at } = clone();
  assert.equal(await getBase(at), "got");
  for (const [f, hash] of Object.entries(REAL.files)) if (!["README.md", ".gitattributes"].includes(f)) assert.equal(`sha256:${createHash("sha256").update(readFileSync(join(at, "wxbase", f))).digest("hex")}`, hash, f);
  // The next build has it already.
  assert.equal(await getBase(at), "here");
});

test("a copy that is here is left as it is, and nothing is fetched", { skip }, async () => {
  const { at } = clone((l) => (l.base.from = "https://nowhere.invalid/x.git"));
  put(at, "wxbase/packages/a.txt", "here");
  assert.equal(await getBase(at), "here");
});

test("a lock that does not say where the base is fetches nothing, and says so", { skip }, async () => {
  const { at, left } = clone((l) => void delete l.base.from);
  assert.equal(await getBase(at), "nowhere");
  assert.deepEqual(left(), ["wxbase.lock.json"]);
});

test("what is not the base the lock names is refused, and nothing of it is left to build from", { skip }, async () => {
  const one = "packages/shell/package.json";
  const wrong: [string, (l: Lock) => void, RegExp][] = [
    ["a file that differs", (l) => (l.files[one] = `sha256:${"0".repeat(64)}`), /does not match the lock's hashes/],
    ["a file the lock does not name", (l) => void delete l.files[one], /not the base the lock names: packages\/shell\/package\.json/],
    ["a file that did not come", (l) => (l.files["packages/shell/src/more.ts"] = `sha256:${"1".repeat(64)}`), /not the base the lock names: packages\/shell\/src\/more\.ts/],
    ["a commit that is not there", (l) => (l.base.commit = "1".repeat(40)), /has no commit 1111111|could not be fetched/],
    ["a short commit", (l) => (l.base.commit = commit.slice(0, 7)), /in full/],
    ["a repo that is not there", (l) => (l.base.from = join(dir, "nothing.git")), /cannot be reached/],
    ["an address that is an option", (l) => (l.base.from = "--upload-pack=x"), /Name the base's snapshot/],
  ];
  for (const [what, change, words] of wrong) {
    const { at, text, left } = clone(change);
    await assert.rejects(getBase(at), words, what);
    assert.deepEqual(left(), ["wxbase.lock.json"], what);
    assert.equal(readFileSync(join(at, "wxbase", "wxbase.lock.json"), "utf8"), text, `${what}: the lock is as it was`);
  }
});

test("a base that has moved on since gives the lock's own commit, not its newest", { skip }, async () => {
  put(repo, "packages/shell/src/new.ts", "export {};\n");
  git("add", "-A");
  git("commit", "-q", "-m", "Moved on");
  const { at } = clone();
  assert.equal(await getBase(at), "got");
  assert.ok(!existsSync(join(at, "wxbase", "packages", "shell", "src", "new.ts")));
});
