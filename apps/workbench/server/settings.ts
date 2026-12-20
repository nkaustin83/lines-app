// Settings kept in Postgres, by Nate's order of Dec 16, Phase D: "a stranger installs Lines from the README with one Deploy button
// and one setup page in the app. No terminal. No hand-run SQL. No second deploy." What the setup page saves is kept here, sealed,
// and read when asked, so nothing waits on a redeploy.
//
// A Vercel variable that is set always wins over a saved one. So a copy that keeps its variables, Nate's own among them, is as it
// was: planning's call, checked against his rulings, kept by the orchestrator.
//
// BETTER_AUTH_SECRET, by the orchestrator's call, Dec 16, (a): with none set on Vercel, Lines makes one of 32 bytes the first
// time it is asked, and keeps it here, so the Deploy button asks only for the setup code. The cost, said plainly: with the secret
// beside the data, a seal guards against a copy of one table, not a copy of the whole database. One set on Vercel always wins.
// If the secret ever changes, what was sealed under the old one can no longer be read, and is pasted again.
//
// It imports nothing that is not node's own.
import { randomBytes } from "node:crypto";

import { seal, unseal } from "./app-token.ts";
import type { Env } from "./sign-in.ts";
import { settingOf } from "./setting-of.ts";

export { settingOf };

export type SettingsPool = { query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> };

/**
 * The names the setup page may save. Nothing else is ever kept here, and nothing else is ever read from here. Agreed with the runs
 * lane, Dec 16: LINES_REPO is the Brief's issue repo, and LINES_RULES_REPO the rules repo; LINES_OWNER is the owner's Slack
 * identity, slack:<team>:<user>, as the Brief reads it, and LINES_OWNER_CLAIM the hash of the code that claims it; LINES_OWNER_ACCOUNT
 * is the owner's Lines account, kept by the setup page; LINES_GITHUB_APP is the App's name and address, as JSON.
 */
export const SAVED = [
  "LINES_GITHUB_CLIENT_ID", "LINES_GITHUB_CLIENT_SECRET", "LINES_GITHUB_APP", "LINES_RULES_REPO", "LINES_RULES_BRANCH", "LINES_REPO",
  "SLACK_BOT_TOKEN", "SLACK_SIGNING_SECRET", "LINES_BRIEF_CHANNEL", "LINES_OWNER", "LINES_OWNER_CLAIM", "LINES_OWNER_ACCOUNT",
  "RESEND_API_KEY", "LINES_EMAIL_FROM",
  // The morning Brief's switch, "1" or "", agreed with the runs lane: on from the page, with no redeploy.
  "LINES_MORNING",
] as const;
export type Saved = (typeof SAVED)[number];
const isSaved = (name: string): name is Saved => (SAVED as readonly string[]).includes(name);

/** The row that holds the made secret: plain, since it is the key the others are sealed under. */
const MADE_SECRET = "BETTER_AUTH_SECRET";
/** Each saved setting's seal is for this use alone. */
const PURPOSE = "lines setting";
/** How long a read is good for, in each copy of the server. One that saves knows at once. */
const TTL_MS = 30_000;

type Held = { at: number; secret: string | null; values: ReadonlyMap<Saved, string>; version: number };
let held: Held = { at: 0, secret: null, values: new Map(), version: 0 };

/** The secret everything is sealed and signed with: Vercel's, else the one made and kept here. */
const secretOf = (base: Env): string | null => settingOf(base, "BETTER_AUTH_SECRET") ?? held.secret;

/**
 * Reads the saved settings, at most once in 30 seconds unless `fresh`. With no BETTER_AUTH_SECRET on Vercel, it makes one the
 * first time, by a single insert, so two copies starting at once keep the same one.
 */
export async function loadSettings(pool: SettingsPool, base: Env, { fresh = false, now = Date.now } = {}): Promise<void> {
  if (!fresh && held.at && now() - held.at < TTL_MS) return;
  let made = held.secret;
  if (!settingOf(base, "BETTER_AUTH_SECRET")) {
    await pool.query(`insert into "lines_settings" ("name", "value") values ($1, $2) on conflict ("name") do nothing`, [MADE_SECRET, randomBytes(32).toString("base64url")]);
    const [row] = (await pool.query(`select "value" from "lines_settings" where "name" = $1`, [MADE_SECRET])).rows;
    made = typeof row?.["value"] === "string" ? row["value"] : null;
  }
  const secret = settingOf(base, "BETTER_AUTH_SECRET") ?? made;
  const values = new Map<Saved, string>();
  if (secret) {
    for (const row of (await pool.query(`select "name", "value" from "lines_settings" where "name" <> $1`, [MADE_SECRET])).rows) {
      const name = String(row["name"]);
      // One sealed under another secret cannot be read: it is as if it were never saved, and the page asks for it again.
      const value = isSaved(name) && typeof row["value"] === "string" ? unseal(secret, row["value"], PURPOSE) : null;
      if (value !== null && isSaved(name)) values.set(name, value);
    }
  }
  const changed = made !== held.secret || values.size !== held.values.size || [...values].some(([k, v]) => held.values.get(k) !== v);
  held = { at: now(), secret: made, values, version: held.version + (changed ? 1 : 0) };
}

/** Saves one setting, sealed, and this copy knows it at once. */
export async function saveSetting(pool: SettingsPool, base: Env, name: Saved, value: string): Promise<void> {
  await loadSettings(pool, base);
  const secret = secretOf(base);
  if (!secret) throw new Error("There is no secret to seal it with.");
  await pool.query(`insert into "lines_settings" ("name", "value", "at") values ($1, $2, now()) on conflict ("name") do update set "value" = excluded."value", "at" = excluded."at"`, [name, seal(secret, value, PURPOSE)]);
  await loadSettings(pool, base, { fresh: true });
}

/**
 * Saves one setting only when there is none yet, by a single insert: true when this one was kept. The owner is kept this way, so
 * two who sign in at the same moment cannot both be the first.
 */
export async function saveFirst(pool: SettingsPool, base: Env, name: Saved, value: string): Promise<boolean> {
  await loadSettings(pool, base);
  const secret = secretOf(base);
  if (!secret) return false;
  const took = (await pool.query(`insert into "lines_settings" ("name", "value", "at") values ($1, $2, now()) on conflict ("name") do nothing returning "name"`, [name, seal(secret, value, PURPOSE)])).rows;
  await loadSettings(pool, base, { fresh: true });
  return took.length === 1;
}

/** What is saved for one setting now, or undefined. Never a Vercel variable's: only what this page kept. */
export async function savedSetting(pool: SettingsPool, base: Env, name: Saved): Promise<string | undefined> {
  await loadSettings(pool, base);
  return held.values.get(name);
}

/** Takes one saved setting away, and this copy knows at once. Never the made secret: it is not a Saved name. */
export async function forgetSetting(pool: SettingsPool, base: Env, name: Saved): Promise<void> {
  await pool.query(`delete from "lines_settings" where "name" = $1`, [name]);
  await loadSettings(pool, base, { fresh: true });
}

/** Changes when a setting does, so what was made from the settings, Better Auth among them, is made again. */
export const settingsVersion = (): number => held.version;

/** Whether this copy's secret was made by Lines and kept beside the data, rather than set on Vercel. The setup page says so. */
export const secretIsMade = (base: Env): boolean => !settingOf(base, "BETTER_AUTH_SECRET");

/**
 * The one Env everything reads: a Vercel variable that is set, else a saved setting, else the made secret. One left blank on Vercel reads as
 * missing, so no reader has to think of it. One the setup page saved as "" stays "": LINES_MORNING, where that is off. Reading it never
 * waits: loadSettings, by withSettings, has read the settings before each request.
 */
export function settingsEnv(base: Env): Env {
  const read = (name: string): string | undefined => settingOf(base, name) ?? (name === "BETTER_AUTH_SECRET" ? (held.secret ?? undefined) : isSaved(name) ? held.values.get(name) : undefined);
  return new Proxy({} as Record<string, string | undefined>, {
    get: (_t, name) => (typeof name === "string" ? read(name) : undefined),
    has: (_t, name) => typeof name === "string" && read(name) !== undefined,
    ownKeys: () => [...new Set([...Object.keys(base), ...held.values.keys(), ...(held.secret ? [MADE_SECRET] : [])])].filter((k) => read(k) !== undefined),
    getOwnPropertyDescriptor: (_t, name) => (typeof name === "string" && read(name) !== undefined ? { value: read(name), enumerable: true, configurable: true, writable: false } : undefined),
  });
}

/** For what runs outside the routes, the Brief's morning and its Slack: the settings, read when they are stale, and the one Env. */
export async function settingsFresh(pool: SettingsPool, base: Env = process.env): Promise<Env> {
  try {
    await loadSettings(pool, base);
  } catch {
    // No database: Vercel's variables alone.
  }
  return settingsEnv(base);
}

/** A route whose settings are read first. With no database, it goes on with Vercel's variables alone. */
export function withSettings<R extends { handler: (request: Request) => Promise<Response> }>(route: R, pool: () => SettingsPool, base: Env): R {
  return {
    ...route,
    handler: async (request: Request) => {
      try {
        await loadSettings(pool(), base);
      } catch {
        // No database: Vercel's variables alone, as before Phase D.
      }
      return route.handler(request);
    },
  };
}

/** For the tests: as at first boot. */
export const forgetSettings = () => void (held = { at: 0, secret: null, values: new Map(), version: 0 });
