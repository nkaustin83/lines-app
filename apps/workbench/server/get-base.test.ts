// The base, fetched where its copy is not there, as Vercel's build does. The base is a stand-in: a git repo on this machine,
// made from the copy here, so nothing is asked of the web.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const bench = fileURLToPath(new URL("..", import.meta.url));
type Got = "here" | "got" | "nowhere";
const { getBase, prepare, INSTALL } = (await import(new URL("../scripts/get-base.mjs", import.meta.url).href)) as { getBase(bench: string, say?: (line: string) => void): Promise<Got>; prepare(bench: string, run: (command: string) => void, say?: (line: string) => void): Promise<Got>; INSTALL: string };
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
  // The pull leaves its files read only.
  if (existsSync(join(root, path))) chmodSync(join(root, path), 0o644);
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

test("a copy that is the lock's is left as it is, and nothing is fetched", { skip }, async () => {
  const { at } = clone();
  assert.equal(await getBase(at), "got");
  // From here on, a fetch would fail.
  const lockFile = join(at, "wxbase", "wxbase.lock.json");
  chmodSync(lockFile, 0o644);
  writeFileSync(lockFile, readFileSync(lockFile, "utf8").replace(repo.replaceAll("\\", "\\\\"), "https://nowhere.invalid/x.git"));
  assert.equal(await getBase(at), "here");
});

// Dec 11: Vercel's build cache kept the copy of 0.6.5 under a lock of 0.6.6, and it was taken as here.
test("a copy that is not the lock's, as a build cache keeps one, is cleared and fetched again", { skip }, async () => {
  const one = "packages/shell/src/chat.tsx";
  const stale: [string, (at: string) => void][] = [
    ["a file of another release", (at) => put(at, `wxbase/${one}`, "export const old = 1;\n")],
    ["a file the lock does not name", (at) => put(at, "wxbase/packages/shell/src/old.ts", "export {};\n")],
    ["a file that is gone", (at) => rmSync(join(at, "wxbase", one))],
    ["only some of it", (at) => rmSync(join(at, "wxbase", "packages", "seam"), { recursive: true })],
  ];
  for (const [what, plant] of stale) {
    const { at } = clone();
    assert.equal(await getBase(at), "got", what);
    chmodSync(join(at, "wxbase", "packages", "shell", "src"), 0o755);
    plant(at);
    // What an install made is not the base's, and is never a reason to fetch.
    put(at, "wxbase/packages/shell/node_modules/x/index.js", "1");
    const said: string[] = [];
    assert.equal(await getBase(at, (l) => said.push(l)), "got", what);
    assert.match(said[0] ?? "", /^The copy here is not the lock's: .*It is fetched again\.$/, what);
    assert.ok(!existsSync(join(at, "wxbase", "packages", "shell", "src", "old.ts")), what);
    assert.equal(await getBase(at), "here", what);
  }
  // One that cannot be fetched again leaves nothing stale to build from.
  const { at, left } = clone();
  await getBase(at);
  put(at, `wxbase/${one}`, "export const old = 1;\n");
  const lockFile = join(at, "wxbase", "wxbase.lock.json");
  chmodSync(lockFile, 0o644);
  writeFileSync(lockFile, readFileSync(lockFile, "utf8").replace(repo.replaceAll("\\", "\\\\"), join(dir, "nothing.git").replaceAll("\\", "\\\\")));
  await assert.rejects(getBase(at), /cannot be reached|could not be fetched/);
  assert.deepEqual(left(), ["wxbase.lock.json"]);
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

// Dec 11: Vercel's build cache kept node_modules linked to the copy of 0.6.5, and the install was skipped because it was there.
test("the workbench's packages are installed over the base every time, a stale node_modules or none", { skip }, async () => {
  for (const [what, plant] of [["none", () => {}], ["one linked to another release", (at: string) => put(at, "node_modules/@wxbase/seam/package.json", '{"version":"0.6.5"}')]] as const) {
    const { at } = clone();
    plant(at);
    for (const want of ["got", "here"]) {
      const ran: string[] = [];
      assert.equal(await prepare(at, (c) => void ran.push(c)), want, what);
      assert.deepEqual(ran, [INSTALL], `${what}, ${want}`);
    }
  }
  // An install that fails stops the build, and with no base to fetch nothing is installed.
  const { at } = clone();
  await assert.rejects(prepare(at, () => { throw new Error("install failed"); }), /install failed/);
  const none = clone((l) => void delete l.base.from);
  const ran: string[] = [];
  assert.equal(await prepare(none.at, (c) => void ran.push(c)), "nowhere");
  assert.deepEqual(ran, []);
});
