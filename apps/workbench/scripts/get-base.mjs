// The base's copy, where there is none: on Vercel, and in a stranger's clone. Git holds only its lock, by Nate's ruling
// wx-public-here, "this repo commits only the lock and the pull script". The lock names where the base is and at which commit,
// with a hash of every file, and what is fetched is that or nothing.
//   node scripts/get-base.mjs
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Files the pull script writes by itself, which follow the script and not the base. */
const ITS_OWN = new Set(["README.md", ".gitattributes"]);

/**
 * Fetches the base into `bench`/wxbase, when its copy is not there. "here" when it was, "got" when it was fetched, and
 * "nowhere" when the lock does not say where the base is. Throws, in plain words, when it is not what the lock says.
 */
export async function getBase(bench, say = () => {}) {
  const copy = join(bench, "wxbase");
  if (existsSync(join(copy, "packages"))) return "here";
  const lockFile = join(copy, "wxbase.lock.json");
  const lockText = readFileSync(lockFile, "utf8");
  const lock = JSON.parse(lockText);
  const { from, commit } = lock.base;
  if (!from) return "nowhere";
  // Nothing half fetched is left to be built from, and the lock is as git has it.
  const undo = () => {
    for (const f of ["packages", "check.mjs", "tsconfig.base.json", "LICENSE", "README.md", ".gitattributes"]) rmSync(join(copy, f), { recursive: true, force: true });
    rmSync(lockFile, { force: true });
    writeFileSync(lockFile, lockText);
  };
  const run = (...args) => spawnSync(process.execPath, args, { cwd: bench, encoding: "utf8" });
  say(`Fetching the base at ${commit.slice(0, 7)}.`);
  const pulled = run(join("tools", "pull.mjs"), "--into", ".", "--from", from, "--at", commit);
  if (pulled.status !== 0) {
    undo();
    throw new Error(`The base could not be fetched, so there is no workbench to build. ${(pulled.stderr || pulled.stdout || "").trim()}`);
  }
  // The pull refuses a file that is not the lock's. A file the lock does not name, or one that did not come, is refused here.
  const got = JSON.parse(readFileSync(lockFile, "utf8"));
  const names = new Set([...Object.keys(lock.files), ...Object.keys(got.files)]);
  const off = [...names].filter((f) => !ITS_OWN.has(f) && lock.files[f] !== got.files[f]);
  if (got.base.commit !== commit) off.push(`its commit, ${got.base.commit.slice(0, 7)}`);
  const checked = off.length ? null : run(join("wxbase", "check.mjs"));
  if (off.length || checked?.status !== 0) {
    undo();
    throw new Error(`What was fetched is not the base the lock names: ${off.join(", ") || (checked?.stdout || checked?.stderr || "").trim()}. Nothing is built from it.`);
  }
  say("The base is here, and every file is the lock's.");
  return "got";
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const got = await getBase(fileURLToPath(new URL("..", import.meta.url)), console.log);
    if (got === "nowhere") throw new Error("The lock does not say where the base is yet.");
    if (got === "here") console.log("The base is here already.");
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  }
}
