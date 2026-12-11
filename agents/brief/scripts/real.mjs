// The one command that reads agents/brief/.env.real.local, the file that holds an admin's secrets on this machine. eve's
// dev server never loads that file, and a vercel env pull never writes it: both stop at .env.local.
//
// Today it has one act: it says which names are set, never a value, and reaches nothing. Each later act, such as making
// the sandbox's labels, is added here after the admin's yes to it.
//
//   node agents/brief/scripts/real.mjs check
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

export const REAL_ENV = ".env.real.local";
export const NAMES = ["SLACK_BOT_TOKEN", "SLACK_SIGNING_SECRET", "GITHUB_SANDBOX_TOKEN", "LINES_OWNER", "LINES_BRIEF_CHANNEL", "LINES_REPO"];

/** Which names the file sets, and any it should not hold. Names only. */
export function namesIn(text) {
  const set = Object.entries(parseEnv(text)).filter(([, value]) => value !== "").map(([name]) => name);
  return { set: NAMES.filter((n) => set.includes(n)), missing: NAMES.filter((n) => !set.includes(n)), unknown: set.filter((n) => !NAMES.includes(n)) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const path = join(dirname(fileURLToPath(import.meta.url)), "..", REAL_ENV);
  if (process.argv[2] !== "check") {
    console.error("Say what to do: node agents/brief/scripts/real.mjs check");
    process.exitCode = 1;
  } else if (!existsSync(path)) {
    console.log(`There is no ${REAL_ENV} yet.`);
  } else {
    const { set, missing, unknown } = namesIn(readFileSync(path, "utf8"));
    console.log(`Set: ${set.join(", ") || "none"}.\nMissing: ${missing.join(", ") || "none"}.`);
    if (unknown.length > 0) console.log(`Names that do not belong here: ${unknown.join(", ")}.`);
  }
}
