// tables.sql against the plugins' own tables, whole. Better Auth's look at its tables as it starts is off (sign-in.ts says why), so this
// is what holds the two the same: each table Better Auth's own migration makes, for sign-in, for agents and for keys, is in tables.sql
// with the same columns, types, not null, defaults, unique columns, indexes and foreign keys. And Better Auth's own look, turned on here, passes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";

import { apiKey } from "@better-auth/api-key";
import { cimd } from "@better-auth/cimd";
import { mcp } from "@better-auth/mcp";
import { PGlite } from "@electric-sql/pglite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { emailOTP, jwt } from "better-auth/plugins";

import { CLIENT_SECRET, poolOver } from "./made-up-auth.mjs";
import { signInOptions } from "./sign-in.ts";

const ENV = { BETTER_AUTH_URL: "https://lines.example", BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough", LINES_GITHUB_CLIENT_ID: "Iv23made", LINES_GITHUB_CLIENT_SECRET: CLIENT_SECRET, RESEND_API_KEY: "made-up", LINES_EMAIL_FROM: "Lines <a@lines.example>", LINES_ADMINS: "ana:7" };
// Every plugin Lines is ever made with, as the channel in agents/brief hands them in.
const kit = { emailOTP, agents: { jwt, mcp, cimd, fetchClientMetadataResource: async () => new Response(null, { status: 404 }) }, apiKey };
const optionsOver = (db: PGlite) => ({ ...signInOptions(ENV, poolOver(db), kit as never)!, logger: { disabled: true } });
const SQL = readFileSync(new URL("./tables.sql", import.meta.url), "utf8");

let theirs: PGlite;
let ours: PGlite;
before(async () => {
  [theirs, ours] = [new PGlite(), new PGlite()];
  await (await getMigrations(optionsOver(theirs) as never)).runMigrations();
  await ours.exec(SQL);
});
after(async () => {
  await theirs.close();
  await ours.close();
});

type Row = Record<string, unknown>;
const rows = async (db: PGlite, sql: string) => (await db.query(sql)).rows as Row[];
const tablesOf = async (db: PGlite) => (await rows(db, `select table_name as t from information_schema.tables where table_schema = 'public' order by 1`)).map((r) => String(r["t"]));
/** A table as it is, with nothing of a name that Postgres or a migration chose. */
async function shapeOf(db: PGlite, table: string) {
  const at = `'public."${table}"'::regclass`;
  const columns = await rows(db, `select column_name as name, udt_name as type, is_nullable as "null", column_default as "default" from information_schema.columns where table_schema = 'public' and table_name = '${table}' order by 1`);
  const indexes = (await rows(db, `select pg_get_indexdef(indexrelid) as d from pg_index where indrelid = ${at}`)).map((r) => String(r["d"]).replace(/INDEX \S+ ON/, "INDEX ON")).sort();
  const links = (await rows(db, `select pg_get_constraintdef(oid) as d from pg_constraint where conrelid = ${at} and contype in ('f', 'c') order by 1`)).map((r) => String(r["d"]));
  return { columns, indexes, links };
}
/** What tables.sql has beside the plugins', each on purpose. */
/** Lines' own: an address that was added is one row, one for each address and one for each account, for rows of that kind alone, so any old rows let it be made. Phase K. */
const MORE_INDEXES: Readonly<Record<string, readonly string[]>> = {
  lines_account: [`CREATE UNIQUE INDEX ON public.lines_account USING btree ("accountId") WHERE ("providerId" = 'email'::text)`, `CREATE UNIQUE INDEX ON public.lines_account USING btree ("userId") WHERE ("providerId" = 'email'::text)`],
};
const MORE: Readonly<Record<string, readonly string[]>> = {
  // The plugin ties a key to no one, so a person taken off would leave theirs: Phase J.
  lines_api_key: [`FOREIGN KEY ("referenceId") REFERENCES lines_user(id) ON DELETE CASCADE`],
};

test("tables.sql has each table the plugins want, and none of them is left out of this test", async () => {
  const want = await tablesOf(theirs);
  assert.deepEqual(want, ["lines_account", "lines_api_key", "lines_jwks", "lines_oauth_access_token", "lines_oauth_client", "lines_oauth_client_assertion", "lines_oauth_client_resource", "lines_oauth_consent", "lines_oauth_refresh_token", "lines_oauth_resource", "lines_rate_limit", "lines_session", "lines_user", "lines_verification"]);
  const have = new Set(await tablesOf(ours));
  assert.deepEqual(want.filter((t) => !have.has(t)), []);
});

test("each has the plugins' own columns, types, not null, defaults, unique columns, indexes and foreign keys, and nothing more but what is said here", async () => {
  for (const table of await tablesOf(theirs)) {
    const [want, have] = [await shapeOf(theirs, table), await shapeOf(ours, table)];
    assert.deepEqual(have.columns, want.columns, `${table}: columns`);
    assert.deepEqual(have.indexes, [...want.indexes, ...(MORE_INDEXES[table] ?? [])].sort(), `${table}: indexes`);
    assert.deepEqual(have.links, [...want.links, ...(MORE[table] ?? [])].sort(), `${table}: foreign keys`);
  }
});

test("Better Auth finds nothing left to make or to add in a database tables.sql made", async () => {
  const m = await getMigrations(optionsOver(ours) as never);
  assert.deepEqual([m.toBeCreated, m.toBeAdded], [[], []]);
});

test("its own look at the tables, which is off in Lines, passes on tables.sql, and fails where a table or a column is missing", async () => {
  const looks = async (db: PGlite) => {
    const o = optionsOver(db);
    const auth = betterAuth({ ...o, advanced: { ...o.advanced, database: { validateSchema: true } } } as never);
    return (auth.api as unknown as { getSession(a: { headers: Headers }): Promise<unknown> }).getSession({ headers: new Headers({ cookie: "__Secure-lines.session_token=made.up" }) }).then(() => "passes", (e: Error) => e.name);
  };
  assert.equal(await looks(ours), "passes");
  for (const broken of [`drop table "lines_api_key" cascade`, `alter table "lines_session" drop column "userAgent"`]) {
    const db = new PGlite();
    await db.exec(SQL);
    await db.exec(broken);
    assert.notEqual(await looks(db), "passes", broken);
    await db.close();
  }
});
