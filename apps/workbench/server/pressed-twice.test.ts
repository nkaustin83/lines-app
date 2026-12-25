// The database goes silent as a press writes, and no one can tell whether it was done. So no words say that it was not, each says where to
// look, and the same press again does nothing twice. Every write of a person's own is here but those with a test beside them: a race's
// (race.test.ts), a draft taken (drafts.test.ts), a way in (sign-in-ways.test.ts), and what goes to GitHub (trouble.test.ts). Better Auth
// over a real Postgres, with tables.sql's own tables. Every name is made up.
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";

import { apiKey } from "@better-auth/api-key";
import { PGlite } from "@electric-sql/pglite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";

import { silentPool } from "../test/silent-pool.ts";
import { AGENTS, OAUTH } from "./agent-routes.ts";
import { APP_KEY } from "./app-token.ts";
import { COMMENTS } from "./comments.ts";
import { DRAFTS } from "./drafts.ts";
import { hostedRoutes } from "./hosted.ts";
import { KEPT } from "./kept.ts";
import { CLIENT_SECRET, madeUpAuth, madeUpGitHub } from "./made-up-auth.mjs";
import { PEOPLE, type PeoplePool } from "./people.ts";
import { callback, type Env, ROUTES, signIn, signInOptions } from "./sign-in.ts";

const ADDRESS = "https://lines.example";
const ENV: Env = { BETTER_AUTH_URL: ADDRESS, BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough", LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET, LINES_ADMINS: "ana:7" };
let made: Awaited<ReturnType<typeof madeUpAuth>>;
let auth: typeof made.auth;
let gitHub = madeUpGitHub();
/** The database, silent at some questions, while one is set. Better Auth asks through it too. */
let silent: ReturnType<typeof silentPool> | null = null;
const query = (sql: string, values?: unknown[]) => (silent ?? (made.pool as unknown as PeoplePool)).query(sql, values);
const through = { query, connect: async () => ({ query, release() {} }), end: async () => {} };
const realFetch = globalThis.fetch;
before(async () => {
  made = await madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions }, ENV, { apiKey });
  await (made.db as unknown as PGlite).exec(readFileSync(new URL("./tables.sql", import.meta.url), "utf8"));
  auth = betterAuth({ ...signInOptions(ENV, through, { apiKey } as never)!, logger: { disabled: true } } as never) as unknown as typeof made.auth;
});
after(async () => {
  globalThis.fetch = realFetch;
  await made.db.close();
});
const rows = async (sql: string, values: unknown[] = []) => (await made.db.query(sql, values)).rows as Record<string, any>[];
const people: Record<string, Awaited<ReturnType<typeof someone>>> = {};
beforeEach(async () => {
  silent = null;
  for (const t of ["lines_keys_ended", "lines_api_key", OAUTH.refresh, OAUTH.access, OAUTH.consent, OAUTH.client, "lines_app", "lines_kept", "lines_drafts", "lines_comments", "lines_session", "lines_account", "lines_user", "lines_verification", "lines_rate_limit"]) await rows(`delete from "${t}"`);
  gitHub = madeUpGitHub();
  globalThis.fetch = (...a) => gitHub.fetch(...a);
  Object.assign(people, { ana: await someone("ana", 7), mallory: await someone("mallory", 99), rob: await someone("rob", 98) });
});
const outside = { env: ENV, auth: () => auth, owner: "ana" };
const routes = hostedRoutes({} as never, { ...outside, pool: () => through as unknown as PeoplePool });

async function someone(login: string, id: number) {
  const jar = new Map<string, string>();
  const ask = (path: string, init: RequestInit & { headers?: Record<string, string> } = {}) => new Request(ADDRESS + path, { ...init, headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), "x-forwarded-for": `203.0.113.${id}`, ...init.headers } });
  const take = (r: Response) => {
    for (const c of r.headers.getSetCookie()) jar.set(c.slice(0, c.indexOf("=")), c.slice(c.indexOf("=") + 1).split(";")[0] ?? "");
  };
  Object.assign(gitHub.says, { login, id, name: login });
  const r = await signIn(ask(`${ROUTES.in}?create`, { headers: { "sec-fetch-site": "same-origin" } }), outside);
  take(r);
  const to = new URL(r.headers.get("location")!);
  gitHub.challenge = to.searchParams.get("code_challenge")!;
  take(await callback(ask(`${ROUTES.back}?code=good&state=${to.searchParams.get("state")}`), outside));
  if (login === "mallory") await rows(`update "lines_user" set "role" = 'member' where "login" = $1`, [login]);
  const [{ id: row }] = (await rows(`select "id" from "lines_user" where "login" = $1`, [login])) as [{ id: string }];
  const press = async (path: string, body: unknown) => {
    const got = await routes.find((x) => x.method === "POST" && x.path === path)!.handler(ask(path, { method: "POST", headers: { origin: ADDRESS, "content-type": "application/json" }, body: JSON.stringify(body) }));
    return { status: got.status, body: (await got.json()) as Record<string, any> };
  };
  return { row, press };
}

const SILENT = "This Lines could not reach its database.";
const LOOK = "Look again before you press again.";
const say = (id: string, words: string) => ({ do: "say", id, rule: "made-up-size", words, names: [] });
const RULE = { id: "no-steps", question: "Pick whether it gives steps.", options: [] };
const PINS = { do: "keep", kind: "pins", value: [{ app: "lines", type: "rule", id: "made-up-size", label: "made-up-size" }] };
const PEM = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs1", format: "pem" } }).privateKey;
const comments = async () => (await rows(`select "id", "words", "was", "removed" is not null as "removed" from "lines_comments" order by "id"`)).map((r) => [r["id"], r["words"], (r["was"] as { words: string }[]).map((w) => w.words), r["removed"]]);

type Press = {
  /** Who presses, where, and what. `first` is what is there before. */
  readonly who: "ana" | "mallory";
  readonly path: string;
  readonly first?: () => Promise<unknown>;
  readonly body: () => unknown;
  /** The write that is met by silence. */
  readonly at: RegExp;
  readonly doing: string;
  readonly next: string;
  readonly state: () => Promise<unknown>;
  /** What the same press gets where it was done before: 200 where it is not said here. */
  readonly again?: number;
};
let key = "";
const member = () => rows(`select "role" from "lines_user" where "login" = 'rob'`);
const PRESSES: Readonly<Record<string, Press>> = {
  "a comment said": { who: "mallory", path: COMMENTS, body: () => say("l1", "Made-up words."), at: /^insert into "lines_comments"/, doing: "say", next: LOOK, state: comments },
  "a comment changed": { who: "mallory", path: COMMENTS, first: () => people["mallory"]!.press(COMMENTS, say("l1", "Made-up words.")), body: () => ({ do: "change", id: "l1", words: "Other words.", names: [] }), at: /^update "lines_comments"/, doing: "change", next: LOOK, state: comments },
  "a comment removed": { who: "mallory", path: COMMENTS, first: () => people["mallory"]!.press(COMMENTS, say("l1", "Made-up words.")), body: () => ({ do: "remove", id: "l1" }), at: /^update "lines_comments"/, doing: "remove", next: LOOK, state: comments },
  "a draft sent": { who: "mallory", path: DRAFTS, body: () => ({ do: "send", key: "draft-a", rule: RULE, labels: {} }), at: /insert into "lines_drafts"/, doing: "send", next: "The draft may not have reached the owner. Send it again in a minute. They get it once.", state: () => rows(`select "by", "key", "rule" from "lines_drafts"`) },
  "a pin kept": { who: "mallory", path: KEPT, body: () => PINS, at: /^insert into "lines_kept"/, doing: "keep", next: "What you keep may be in your browser only.", state: () => rows(`select "what", "value" from "lines_kept"`) },
  "Forget": { who: "mallory", path: KEPT, first: () => people["mallory"]!.press(KEPT, PINS), body: () => ({ do: "forget" }), at: /^delete from "lines_kept"/, doing: "forget", next: "What it keeps for you may still be there. Forget it again in a minute.", state: () => rows(`select "what", "value" from "lines_kept"`) },
  "a person let in": { who: "ana", path: PEOPLE, body: () => ({ do: "member", id: people["rob"]!.row }), at: /^update "lines_user"/, doing: "member", next: LOOK, state: member },
  "a person removed": { who: "ana", path: PEOPLE, body: () => ({ do: "remove", id: people["rob"]!.row }), at: /^delete from "lines_user"/, doing: "remove", next: LOOK, state: member, again: 404 },
  "the App's key kept": { who: "ana", path: APP_KEY, body: () => ({ do: "keep", key: PEM }), at: /^insert into "lines_app"/, doing: "keep the app key", next: LOOK, state: () => rows(`select "sealed" is not null as "kept" from "lines_app"`) },
  "own tokens only": { who: "ana", path: APP_KEY, body: () => ({ do: "own-tokens-only", on: true }), at: /^insert into "lines_app"/, doing: "own tokens only", next: LOOK, state: () => rows(`select "own_tokens_only" from "lines_app"`) },
  "a key ended": { who: "mallory", path: AGENTS, first: async () => (key = (await people["mallory"]!.press(AGENTS, { do: "make-key", name: "x" })).body["id"]), body: () => ({ do: "end-key", id: key }), at: /^with off as/, doing: "end-key", next: LOOK, state: () => rows(`select k."enabled", e."by" from "lines_api_key" k left join "lines_keys_ended" e on e."key" = k."id"`), again: 404 },
  "an agent disconnected": {
    who: "mallory", path: AGENTS,
    first: async () => {
      await rows(`insert into "${OAUTH.client}" ("id", "clientId", "name", "redirectUris") values ('k1', 'https://agent.example/c.json', 'Some Agent', '["http://localhost:1/callback"]')`);
      await rows(`insert into "${OAUTH.consent}" ("id", "clientId", "userId", "scopes", "createdAt", "updatedAt") values ('c1', 'https://agent.example/c.json', $1, '["lines.ask"]', now(), now())`, [people["mallory"]!.row]);
    },
    body: () => ({ do: "disconnect", clientId: "https://agent.example/c.json" }), at: /^delete from "[a-z_]*consent"/, doing: "disconnect", next: LOOK, state: () => rows(`select "clientId" from "${OAUTH.consent}"`), again: 404,
  },
};

for (const [what, p] of Object.entries(PRESSES))
  test(`the answer is lost as this is done, or before it is: ${what}. No words say that it was not, and the same press again leaves what one press does`, async (t) => {
    const said = t.mock.method(console, "error", () => {});
    const press = () => people[p.who]!.press(p.path, p.body());
    const fresh = async () => {
      for (const table of ["lines_keys_ended", "lines_api_key", OAUTH.consent, OAUTH.client, "lines_app", "lines_kept", "lines_drafts", "lines_comments"]) await rows(`delete from "${table}"`);
      if (!(await member()).length) people["rob"] = await someone("rob", 98);
      await rows(`update "lines_user" set "role" = null where "login" = 'rob'`);
      await p.first?.();
      return p.state();
    };
    // What one press does, with nothing lost.
    const was = await fresh();
    assert.equal((await press()).status, 200);
    const is = await p.state();
    assert.notDeepEqual(is, was);
    for (const done of [true, false]) {
      assert.deepEqual(await fresh(), was);
      silent = silentPool(made.pool as never, { at: p.at, done, times: 1 });
      const got = await press();
      assert.deepEqual([got.status, got.body["why"], silent.lost], [503, `${SILENT} ${p.next}`, 1]);
      assert.deepEqual(await p.state(), done ? is : was);
      assert.equal((await press()).status, done ? (p.again ?? 200) : 200);
      assert.deepEqual(await p.state(), is);
      silent = null;
    }
    assert.deepEqual(said.mock.calls.map((c) => c.arguments), [1, 2].map(() => [`POST ${p.path} failed at ${p.doing}, asking the database: Error`]));
  });

test("the answer is lost as a key is made, or before: the words say that one may be there that no one has seen, and to disconnect it. A second press makes another", async (t) => {
  const said = t.mock.method(console, "error", () => {});
  const made_ = () => rows(`select "name" from "lines_api_key" where "enabled"`);
  for (const done of [true, false]) {
    await rows(`delete from "lines_api_key"`);
    silent = silentPool(made.pool as never, { at: /^insert into "lines_api_key"/, done, times: 1 });
    const got = await people["mallory"]!.press(AGENTS, { do: "make-key", name: "Claude Code" });
    assert.deepEqual([got.status, got.body], [503, { why: `${SILENT} A key may have been made that no one has seen. If it is in your list, disconnect it. Then make another.` }]);
    // Asked nothing more of a database that is silent, so a person waits for one answer and not two.
    assert.equal(silent.asked.filter((sql) => sql.includes("to_regclass")).length, 0);
    assert.equal((await made_()).length, done ? 1 : 0);
    assert.equal((await people["mallory"]!.press(AGENTS, { do: "make-key", name: "Claude Code" })).status, 200);
    assert.equal((await made_()).length, done ? 2 : 1, "it is the one press that is not safe to make twice, and its words say so");
    silent = null;
  }
  assert.deepEqual(said.mock.calls.map((c) => c.arguments), [1, 2].map(() => [`POST ${AGENTS} failed at make-key, asking the database: Error`]));
});

test("a comment changed to the words it has keeps no older words of the same; to others, it does", async () => {
  const { press } = people["mallory"]!;
  await press(COMMENTS, say("l1", "One."));
  for (const words of ["Two.", "Two.", "Three."]) await press(COMMENTS, { do: "change", id: "l1", words, names: [] });
  assert.deepEqual(await comments(), [["l1", "Three.", ["One.", "Two."], false]]);
});

test("silent at a read, before anything is written, each press says the same, and nothing is there", async (t) => {
  t.mock.method(console, "error", () => {});
  for (const [what, p] of Object.entries(PRESSES)) {
    silent = silentPool(made.pool as never, { at: /^select "id" from "lines_user"|from "lines_user" u|"lines_drafts" where "by" like|^select \* from "lines_comments"|^select .* from "lines_app"/, done: false });
    const got = await people[p.who]!.press(p.path, p.body());
    silent = null;
    if (got.status !== 200) assert.deepEqual([got.status, String(got.body["why"]).startsWith(SILENT), /nothing|no key|not (sent|said|added)/i.test(got.body["why"])], [503, true, false], `${what}: ${got.body["why"]}`);
  }
});
