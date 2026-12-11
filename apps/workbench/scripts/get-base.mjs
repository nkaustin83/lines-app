// The base's copy, where there is none: on Vercel, and in a stranger's clone. Git holds only its lock, by Nate's ruling
// wx-public-here, "this repo commits only the lock and the pull script". The lock names where the base is and at which commit,
// with a hash of every file, and what is fetched is that or nothing.
//   node scripts/get-base.mjs
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Files the pull script writes by itself, which follow the script and not the base. */
const ITS_OWN = new Set(["README.md", ".gitattributes"]);

/** Made by installing, never by the base. */
const INSTALLED = new Set(["node_modules", ".turbo"]);

/** Each file of the copy that is not the lock's: changed, gone, or not named. */
function offFrom(copy, lock) {
  const there = [];
  const walk = (rel) => {
    for (const e of readdirSync(join(copy, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (!INSTALLED.has(e.name)) walk(r);
      } else if (r !== "wxbase.lock.json" && !ITS_OWN.has(r)) there.push(r);
    }
  };
  walk("");
  const hash = (f) => `sha256:${createHash("sha256").update(readFileSync(join(copy, f))).digest("hex")}`;
  const named = Object.keys(lock.files).filter((f) => !ITS_OWN.has(f));
  return [...named.filter((f) => !there.includes(f) || hash(f) !== lock.files[f]), ...there.filter((f) => !(f in lock.files))];
}

/**
 * Fetches the base into `bench`/wxbase, when its copy is not there, or is not the lock's. "here" when it was, "got" when it was
 * fetched, and "nowhere" when the lock does not say where the base is. Throws, in plain words, when it is not what the lock says.
 *
 * Dec 11: Vercel's build cache kept the copy of 0.6.5 under a lock of 0.6.6. It was taken as here, and the build failed. A copy
 * is used only when every file is the lock's. One that is not is cleared and fetched again, so a stale base never goes out.
 */
export async function getBase(bench, say = () => {}) {
  const copy = join(bench, "wxbase");
  const lockFile = join(copy, "wxbase.lock.json");
  const lockText = readFileSync(lockFile, "utf8");
  const lock = JSON.parse(lockText);
  if (existsSync(join(copy, "packages"))) {
    const off = offFrom(copy, lock);
    if (!off.length) return "here";
    say(`The copy here is not the lock's: ${off.slice(0, 3).join(", ")}${off.length > 3 ? `, and ${off.length - 3} more` : ""}. It is fetched again.`);
    for (const e of readdirSync(copy)) if (e !== "wxbase.lock.json") rmSync(join(copy, e), { recursive: true, force: true });
  }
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

/** The install a build needs, with what it is built with, whatever the machine says of production. */
export const INSTALL = "pnpm install --frozen-lockfile --prod=false";

/**
 * The base, and then the workbench's packages installed over it, every time. Dec 11: Vercel's build cache kept node_modules
 * linked to the copy of 0.6.5. The base was fetched again at 0.6.6, the install was skipped because node_modules was there,
 * and the build failed. With a warm store a frozen install takes seconds. `run` throws, or stops, when the install fails.
 */
export async function prepare(bench, run, say = () => {}) {
  const got = await getBase(bench, say);
  if (got !== "nowhere") run(INSTALL);
  return got;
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
