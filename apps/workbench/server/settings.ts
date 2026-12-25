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
// It imports nothing that is not node's own or Lines'.
import { randomBytes } from "node:crypto";

import { ownerGitHub } from "./owner-file.ts";
import { seal, unseal } from "./app-token.ts";
import type { Env } from "./sign-in.ts";
import { gaveNoAnswer, inItsTime, NO_ANSWER, noteSettings } from "./no-answer.ts";
import { NUMBERS, settingOf } from "./setting-of.ts";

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
/**
 * GitHub's number for each handle a setting names with none, as JSON, plain: both are public at GitHub, and a seal that a changed secret
 * could no longer open would shut the owner out. A person can give up a handle and another can take it, and the number never moves, so
 * sign-in.ts lets no one be the owner or an admin by a handle alone. The setup page writes the owner's at the claim. A copy from before
 * Dec 20 has it read once, keepNumbers below. It is read from here alone, and never from Vercel's variables: there, a setting says the
 * number itself, as ana:1234.
 */
export { NUMBERS };
/** How long a read is good for, in each copy of the server. One that saves knows at once. */
const TTL_MS = 30_000;

type Held = { at: number; secret: string | null; values: ReadonlyMap<Saved, string>; numbers?: string | undefined; version: number };
let held: Held = { at: 0, secret: null, values: new Map(), version: 0 };

/** The secret everything is sealed and signed with: Vercel's, else the one made and kept here. */
const secretOf = (base: Env): string | null => settingOf(base, "BETTER_AUTH_SECRET") ?? held.secret;

/** Each handle the settings name, in small letters, whether or not it says its number, and the one the setup page kept. */
function handlesNamed(base: Env, claimed: string | undefined): string[] {
  const named = [...(settingOf(base, "LINES_ADMINS") ?? "").split(","), settingOf(base, "LINES_OWNER_ACCOUNT") ?? claimed ?? "", ownerGitHub() ?? ""];
  return [...new Set(named.map((n) => n.trim().replace(/^@/, "").split(":")[0]!.toLowerCase()).filter((n) => /^[a-z0-9-]{1,39}$/.test(n)))];
}
/**
 * Once, for a copy from before Dec 20, at its first read of the settings after the update, which comes before any sign-in is answered: the
 * number of each handle the settings name, from the account that was let in under it, on its row. Two accounts that have held a handle, or
 * none, keep no number, and then no one is anyone by it: sign-in.ts says what its owner sets on Vercel. The owner the setup page kept had
 * an account before it was kept, so one made later that has the handle is someone else. (A minute is let go: a row has the server's clock, and
 * a setting the database's.) Never read from the rows again: whoever signs in
 * next with a handle says nothing of whose it was.
 *
 * The same for who wrote each comment, from the same rows: an account made after a comment did not write it. A copy from before comments
 * has none, and that stops nothing.
 */
async function keepNumbers(pool: SettingsPool, base: Env, claimed: string | undefined): Promise<string | undefined> {
  const held = async () => (await pool.query(`select "value" from "lines_settings" where "name" = $1`, [NUMBERS])).rows[0]?.["value"];
  const now = await held();
  if (typeof now === "string") return now;
  await pool.query(`update "lines_comments" c set "by" = c."by" || jsonb_build_object('of', h."id") from (
      select lower("login") as "login", min("githubId") as "id", min("createdAt") as "since" from "lines_user" where "login" is not null and "githubId" is not null group by 1 having count(distinct "githubId") = 1) h
    where not (c."by" ? 'of') and lower(c."by" ->> 'id') = h."login" and c."at" >= h."since" - interval '1 minute'`).catch((e: unknown) => {
    // With no answer, no one can tell whether they have their numbers, and the row under this marks it done for good. So it stops here, and the
    // next read asks again: those that have a number are left as they are.
    if (gaveNoAnswer(e)) throw e;
  });
  const onVercel = settingOf(base, "LINES_OWNER_ACCOUNT") !== undefined;
  await pool.query(
    `insert into "lines_settings" ("name", "value") select $1, coalesce(jsonb_object_agg(h."login", h."id"), '{}'::jsonb)::text from (
       select lower("login") as "login", min("githubId") as "id" from "lines_user" where lower("login") = any($2::text[]) and "githubId" is not null group by 1
       having count(distinct "githubId") = 1
          and (lower("login") is distinct from $3::text or min("createdAt") <= coalesce((select "at" from "lines_settings" where "name" = 'LINES_OWNER_ACCOUNT'), now()) + interval '1 minute')) h
     on conflict ("name") do nothing`,
    [NUMBERS, handlesNamed(base, claimed), !onVercel && claimed ? claimed.toLowerCase() : null],
  );
  const kept = await held();
  return typeof kept === "string" ? kept : undefined;
}

/**
 * Reads the saved settings, at most once in 30 seconds unless `fresh`. With no BETTER_AUTH_SECRET on Vercel, it makes one the
 * first time, by a single insert, so two copies starting at once keep the same one.
 */
export async function loadSettings(pool: SettingsPool, base: Env, { fresh = false, now = Date.now } = {}): Promise<void> {
  if (!fresh && held.at && now() - held.at < TTL_MS) return;
  try {
    await readSettings(pool, base, now);
    noteSettings(false);
  } catch (e) {
    // What was read before is kept, and goes on being true. A copy that never read any says so, where it would have claimed what they are.
    noteSettings(held.at === 0 && gaveNoAnswer(e));
    throw e;
  }
}

async function readSettings(pool: SettingsPool, base: Env, now: () => number): Promise<void> {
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
  // With an error here there are no numbers, so no one is anyone by a handle until the next read, and the other settings are as read. With no
  // answer at all, nothing was read, or the owner would be told that they wait for their own yes.
  const numbers = await keepNumbers(pool, base, values.get("LINES_OWNER_ACCOUNT")).catch((e: unknown) => {
    if (gaveNoAnswer(e)) throw e;
    return undefined;
  });
  const changed = numbers !== held.numbers || made !== held.secret || values.size !== held.values.size || [...values].some(([k, v]) => held.values.get(k) !== v);
  held = { at: now(), secret: made, values, numbers, version: held.version + (changed ? 1 : 0) };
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

/**
 * The owner, kept as saveFirst keeps a setting, by one statement: the first alone. One known by a GitHub handle is kept with GitHub's
 * number for them, or not at all.
 */
export async function saveOwner(pool: SettingsPool, base: Env, signer: string, number: string | null): Promise<boolean> {
  if (number === null) return await saveFirst(pool, base, "LINES_OWNER_ACCOUNT", signer);
  await loadSettings(pool, base);
  const secret = secretOf(base);
  if (!secret) return false;
  const took = (await pool.query(
    `with won as (insert into "lines_settings" ("name", "value", "at") values ('LINES_OWNER_ACCOUNT', $1, now()) on conflict ("name") do nothing returning "name")
     insert into "lines_settings" ("name", "value") select $2, $3 from won
     on conflict ("name") do update set "value" = ("lines_settings"."value"::jsonb || excluded."value"::jsonb)::text returning "name"`,
    [seal(secret, signer, PURPOSE), NUMBERS, JSON.stringify({ [signer.toLowerCase()]: number })],
  )).rows;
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

/** Which App's keys were asked of GitHub last, and by which request. Plain, since it holds no key, and it is no setting's name. */
const APP_ASKED = "app-asked";
/**
 * Takes the one place to ask GitHub for an App's keys. GitHub does not say that its code works twice, so it is sent once. The first request to
 * ask for `id` has the place, and has it still when it asks again. It writes, and it looks at the other table the keys go to, so a database
 * that could not keep them is met before the code is spent.
 */
export async function placeToAsk(pool: SettingsPool, id: string, by: string, at: number): Promise<{ readonly by: string; readonly at: number }> {
  const [row] = (await pool.query(
    `insert into "lines_settings" as s ("name", "value") values ($1, $2)
     on conflict ("name") do update set "value" = case when s."value"::jsonb ->> 'id' = excluded."value"::jsonb ->> 'id' then s."value" else excluded."value" end
     returning "value", (select count(*) from "lines_app") as "apps"`,
    [APP_ASKED, JSON.stringify({ id, by, at })],
  )).rows;
  return JSON.parse(String(row?.["value"])) as { by: string; at: number };
}

/** An App's private key and its settings, each sealed, so whoever holds them until the database takes them holds no key in the open. */
export type SealedApp = { readonly key: string; readonly settings: readonly (readonly [Saved, string])[] };
export function sealApp(base: Env, pem: string, settings: readonly (readonly [Saved, string])[]): SealedApp {
  const secret = secretOf(base);
  if (!secret) throw new Error("There is no secret to seal it with.");
  return { key: seal(secret, pem), settings: settings.map(([name, value]) => [name, seal(secret, value, PURPOSE)] as const) };
}
/** Keeps all of it by one statement, so no copy ever holds one App's key beside another's name. Each is by its name, so it is safe to make twice. */
export async function saveApp(pool: SettingsPool, base: Env, app: SealedApp): Promise<void> {
  await pool.query(
    `with "key" as (insert into "lines_app" ("id", "sealed", "kept_at") values ('app', $1, now()) on conflict ("id") do update set "sealed" = excluded."sealed", "kept_at" = excluded."kept_at")
     insert into "lines_settings" ("name", "value", "at") values ${app.settings.map((_, k) => `($${2 * k + 2}, $${2 * k + 3}, now())`).join(", ")}
     on conflict ("name") do update set "value" = excluded."value", "at" = excluded."at"`,
    [app.key, ...app.settings.flat()],
  );
  // This copy knows at once, with no question more that could go unanswered, and it reads them all again at the next request.
  const values = new Map(held.values);
  for (const [name, sealed] of app.settings) values.set(name, unseal(secretOf(base) ?? "", sealed, PURPOSE) ?? "");
  held = { ...held, at: Math.min(held.at, 1), values, version: held.version + 1 };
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
  const read = (name: string): string | undefined => name === NUMBERS ? held.numbers : settingOf(base, name) ?? (name === "BETTER_AUTH_SECRET" ? (held.secret ?? undefined) : isSaved(name) ? held.values.get(name) : undefined);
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

/**
 * A route whose settings are read first. With no database, it goes on with Vercel's variables alone, and one that asks who is here, or sends a
 * person to sign in, says that itself: settingsUnread, no-answer.ts. So a route that asks neither answers as it always did.
 */
export function withSettings<R extends { handler: (request: Request) => Promise<Response> }>(route: R, pool: () => SettingsPool, base: Env): R {
  return {
    ...route,
    handler: async (request: Request) => {
      // No database: Vercel's variables alone, as before Phase D.
      const got = await inItsTime(request, () => loadSettings(pool(), base)).catch(() => null);
      // A read that is late goes on by itself. Until it ends, a copy that never read any says so, as where there was no answer.
      if (got === NO_ANSWER && held.at === 0) noteSettings(true);
      return route.handler(request);
    },
  };
}

/** For the tests: as at first boot. */
export const forgetSettings = (): void => {
  held = { at: 0, secret: null, values: new Map(), version: 0 };
  noteSettings(false);
};
