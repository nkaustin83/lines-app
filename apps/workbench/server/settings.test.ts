// Settings kept in Postgres, Phase D: sealed, read when asked, a Vercel variable always first, and a secret made when there is none.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";

import { PGlite } from "@electric-sql/pglite";

import { unseal } from "./app-token.ts";
import { poolOver } from "./made-up-auth.mjs";
import { repoOf } from "./hosted.ts";
import { forgetSettings, loadSettings, saveFirst, SAVED, saveSetting, secretIsMade, settingOf, settingsEnv, settingsVersion, type SettingsPool, withSettings } from "./settings.ts";
import { settingOf as alone } from "./setting-of.ts";
import { addressOf, signInOptions } from "./sign-in.ts";

const SECRET = "a made-up Secret 4 the tests, long enough";
/** A made-up bot token, made at run time: no file of Lines holds a token's shape, so the public cut's scan stays strict. */
const BOT = ["xoxb", "made-up-token"].join("-");
let db: PGlite;
let pool: SettingsPool;
before(async () => {
  db = new PGlite();
  pool = poolOver(db) as SettingsPool;
  await db.query(/create table if not exists "lines_settings"[^;]*;/.exec(readFileSync(new URL("./tables.sql", import.meta.url), "utf8"))![0]);
});
after(() => db.close());
beforeEach(async () => {
  await db.query(`delete from "lines_settings"`);
  forgetSettings();
});
const rows = async () => (await db.query(`select * from "lines_settings" order by "name"`)).rows as { name: string; value: string }[];

test("a saved setting is sealed, read when asked, and no Vercel variable is needed for it", async () => {
  const base = { BETTER_AUTH_SECRET: SECRET };
  await saveSetting(pool, base, "SLACK_BOT_TOKEN", BOT);
  const env = settingsEnv(base);
  assert.equal(env["SLACK_BOT_TOKEN"], BOT);
  const [row] = await rows();
  assert.doesNotMatch(row!.value, /xoxb/);
  assert.equal(unseal(SECRET, row!.value, "lines setting"), BOT);
  // Not under the App key's purpose: one key for each use.
  assert.equal(unseal(SECRET, row!.value), null);
  // In a spread too, as the code that takes an Env may make one.
  assert.equal({ ...env }["SLACK_BOT_TOKEN"], BOT);
  assert.equal("SLACK_BOT_TOKEN" in env, true);
});

test("a Vercel variable that is set always wins over a saved one: a copy that keeps its variables is as it was", async () => {
  const base = { BETTER_AUTH_SECRET: SECRET, LINES_RULES_REPO: "nate/lines" };
  await saveSetting(pool, base, "LINES_RULES_REPO", "someone/else");
  assert.equal(settingsEnv(base)["LINES_RULES_REPO"], "nate/lines");
  // An empty one is not set.
  assert.equal(settingsEnv({ ...base, LINES_RULES_REPO: "" })["LINES_RULES_REPO"], "someone/else");
});

// The engine found it, Dec 19: .env.example lists every name with nothing after it, and Vercel lets a person save an empty value. By the
// orchestrator's order, blank and spaces alone are missing, said in one place. Each name here broke something when it was blank.
const VERCEL = { VERCEL_PROJECT_PRODUCTION_URL: "lines-copy.example", VERCEL_GIT_REPO_OWNER: "dana", VERCEL_GIT_REPO_SLUG: "lines", VERCEL_GIT_COMMIT_REF: "main" };
const BLANKS = ["", " ", "   ", "\t", "\n"];
test("a blank BETTER_AUTH_URL goes on to Vercel's own address, so sign-in stays on for everyone", () => {
  const ways = { BETTER_AUTH_SECRET: SECRET, LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: "made-up" };
  for (const blank of BLANKS) {
    const env = settingsEnv({ ...VERCEL, ...ways, BETTER_AUTH_URL: blank });
    assert.equal(addressOf(env), "https://lines-copy.example", JSON.stringify(blank));
    assert.ok(signInOptions(env, {}), JSON.stringify(blank));
  }
  assert.equal(addressOf(settingsEnv({ ...VERCEL, BETTER_AUTH_URL: "https://lines.example" })), "https://lines.example");
});

test("a blank LINES_RULES_REPO, LINES_RULES_BRANCH or LINES_RULES_VIA leaves Lines knowing its repo, as with none", () => {
  const none = repoOf(settingsEnv(VERCEL));
  assert.deepEqual(none, { owner: "dana", repo: "lines", branch: "main", via: "commit" });
  for (const blank of BLANKS) {
    for (const name of ["LINES_RULES_REPO", "LINES_RULES_BRANCH", "LINES_RULES_VIA"]) assert.deepEqual(repoOf(settingsEnv({ ...VERCEL, [name]: blank })), none, `${name} ${JSON.stringify(blank)}`);
    assert.deepEqual(repoOf(settingsEnv({ ...VERCEL, LINES_RULES_REPO: blank, LINES_RULES_BRANCH: blank, LINES_RULES_VIA: blank })), none);
  }
});

test("every name .env.example lists reads the same blank as left out, with nothing saved and with a saved one, which then counts", async () => {
  const names = [...readFileSync(new URL("../../../agents/brief/.env.example", import.meta.url), "utf8").matchAll(/^([A-Z][A-Z0-9_]+)=/gm)].map((m) => m[1]!);
  assert.ok(names.length > 30, `${names.length} names`);
  for (const name of new Set([...names, ...SAVED])) {
    for (const blank of BLANKS) {
      assert.equal(settingOf({ [name]: blank }, name), undefined, name);
      const env = settingsEnv({ [name]: blank });
      assert.deepEqual([env[name], name in env, Object.keys(env).includes(name)], [undefined, false, false], `${name} ${JSON.stringify(blank)}`);
    }
  }
  const base = { BETTER_AUTH_SECRET: SECRET };
  for (const name of SAVED) await saveSetting(pool, base, name, `saved ${name}`);
  for (const name of SAVED) for (const blank of BLANKS) assert.equal(settingsEnv({ ...base, [name]: blank })[name], `saved ${name}`);
  // The whole example file pasted into Vercel as it is: just what Vercel itself says, and the secret Lines makes.
  forgetSettings();
  await db.query(`delete from "lines_settings"`);
  const pasted = { ...Object.fromEntries(names.map((n) => [n, ""])), ...VERCEL };
  await loadSettings(pool, pasted);
  assert.deepEqual(Object.keys(settingsEnv(pasted)).sort(), [...Object.keys(VERCEL), "BETTER_AUTH_SECRET"].sort());
});

test("a setting the page saved as nothing on purpose stays nothing, and is not taken for missing: the morning, switched off", async () => {
  const base = { BETTER_AUTH_SECRET: SECRET };
  await saveSetting(pool, base, "LINES_MORNING", "");
  for (const on of [base, { ...base, LINES_MORNING: "" }, { ...base, LINES_MORNING: "  " }]) assert.deepEqual([settingsEnv(on)["LINES_MORNING"], "LINES_MORNING" in settingsEnv(on)], ["", true]);
  assert.equal(settingsEnv({ ...base, LINES_MORNING: "1" })["LINES_MORNING"], "1", "one set on Vercel still wins");
});

test("settingOf imports nothing, so a visitor's route may read by it and load nothing else", () => {
  assert.doesNotMatch(readFileSync(new URL("./setting-of.ts", import.meta.url), "utf8"), /^\s*(import|export .* from)\b|\bimport\(|\brequire\(/m);
  assert.equal(settingOf, alone);
});

test("a value comes back as it was set, spaces around it and all", () => {
  assert.equal(settingOf({ X: " a b " }, "X"), " a b ");
  assert.equal(settingOf({}, "X"), undefined);
});

test("with no secret on Vercel, one is made the first time, kept, and the same in every copy; one set on Vercel wins", async () => {
  await loadSettings(pool, {});
  const made = settingsEnv({})["BETTER_AUTH_SECRET"];
  assert.ok(made && made.length >= 32);
  assert.equal(secretIsMade({}), true);
  // Another copy, starting fresh, reads the same one.
  forgetSettings();
  await loadSettings(pool, {});
  assert.equal(settingsEnv({})["BETTER_AUTH_SECRET"], made);
  assert.equal((await rows()).filter((r) => r.name === "BETTER_AUTH_SECRET").length, 1);
  // Vercel's wins, and nothing is made beside it.
  await db.query(`delete from "lines_settings"`);
  forgetSettings();
  await loadSettings(pool, { BETTER_AUTH_SECRET: SECRET });
  assert.deepEqual([settingsEnv({ BETTER_AUTH_SECRET: SECRET })["BETTER_AUTH_SECRET"], secretIsMade({ BETTER_AUTH_SECRET: SECRET }), (await rows()).length], [SECRET, false, 0]);
});

test("under another secret, what was sealed cannot be read, and reads as never saved", async () => {
  await saveSetting(pool, { BETTER_AUTH_SECRET: SECRET }, "SLACK_SIGNING_SECRET", "made-up-signing");
  forgetSettings();
  const other = { BETTER_AUTH_SECRET: "another made-up secret, also long enough" };
  await loadSettings(pool, other);
  assert.equal(settingsEnv(other)["SLACK_SIGNING_SECRET"], undefined);
});

test("only the names the setup page may save are ever read from here", async () => {
  const base = { BETTER_AUTH_SECRET: SECRET };
  await saveSetting(pool, base, "LINES_OWNER_ACCOUNT", "lines:Xk3 Dana");
  const { seal } = await import("./app-token.ts");
  await db.query(`insert into "lines_settings" ("name", "value") values ('LINES_ADMINS', $1)`, [seal(SECRET, "mallory", "lines setting")]);
  await loadSettings(pool, base, { fresh: true });
  assert.deepEqual([settingsEnv(base)["LINES_OWNER_ACCOUNT"], settingsEnv(base)["LINES_ADMINS"]], ["lines:Xk3 Dana", undefined]);
});

test("the first to be kept is the only one: a second at the same moment is refused", async () => {
  const base = { BETTER_AUTH_SECRET: SECRET };
  const [a, b] = await Promise.all([saveFirst(pool, base, "LINES_OWNER_ACCOUNT", "lines:A1 Ana"), saveFirst(pool, base, "LINES_OWNER_ACCOUNT", "lines:B2 Bo")]);
  assert.deepEqual([a, b].sort(), [false, true]);
  assert.equal(settingsEnv(base)["LINES_OWNER_ACCOUNT"], a ? "lines:A1 Ana" : "lines:B2 Bo");
  assert.equal(await saveFirst(pool, base, "LINES_OWNER_ACCOUNT", "lines:C3 Cy"), false);
});

test("a change is read in 30 seconds by every copy, at once by the one that saved, and the version moves with it", async () => {
  const base = { BETTER_AUTH_SECRET: SECRET };
  let t = 1_000_000;
  const now = () => t;
  await loadSettings(pool, base, { now });
  const v = settingsVersion();
  // Another copy saves.
  const { seal } = await import("./app-token.ts");
  await db.query(`insert into "lines_settings" ("name", "value") values ('LINES_BRIEF_CHANNEL', $1)`, [seal(SECRET, "C0MADEUP", "lines setting")]);
  await loadSettings(pool, base, { now });
  assert.equal(settingsEnv(base)["LINES_BRIEF_CHANNEL"], undefined);
  t += 30_001;
  await loadSettings(pool, base, { now });
  assert.equal(settingsEnv(base)["LINES_BRIEF_CHANNEL"], "C0MADEUP");
  assert.ok(settingsVersion() > v);
});

test("a route reads the settings first, and with no database goes on with Vercel's variables", async () => {
  const base = { BETTER_AUTH_SECRET: SECRET };
  await saveSetting(pool, base, "LINES_RULES_BRANCH", "main");
  forgetSettings();
  const seen: (string | undefined)[] = [];
  const route = { method: "GET", path: "/x", handler: async (_r: Request) => (seen.push(settingsEnv(base)["LINES_RULES_BRANCH"]), new Response()) };
  await withSettings(route, () => pool, base).handler(new Request("https://lines.example/x"));
  await withSettings(route, () => { throw new Error("no database"); }, base).handler(new Request("https://lines.example/x"));
  assert.deepEqual(seen, ["main", "main"]);
});

test("an empty value is a value: saved as \"\", read as \"\"", async () => {
  const base = { BETTER_AUTH_SECRET: SECRET };
  await saveSetting(pool, base, "LINES_MORNING", "");
  assert.equal(settingsEnv(base)["LINES_MORNING"], "");
});
