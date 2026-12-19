// Where the Brief keeps things: files here, Postgres in production alone. The whole Brief is run on a real Postgres,
// PGlite, which answers later, as Neon does. So a call not waited for shows here.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

import "./agent-imports.ts";
import { makeTables, PostgresStore, TicketStore, type Sql } from "@eve-lines/lane";

const OWNER = "slack:T0LINES:U0NATE";
const dir = mkdtempSync(join(tmpdir(), "lines-store-"));
Object.assign(process.env, { LINES_SPIKE: "1", LINES_DECISION_MODEL: "mock", LINES_OWNER: OWNER, LINES_STORE_DIR: dir });
delete process.env.GITHUB_API_BASE_URL;
const { openKeep, StoreError, useKeep } = await import("../agent/lib/store.ts");
const { postBrief, briefOnAsk, morningSaid } = await import("../agent/lib/post.ts");
const { answerTap } = await import("../agent/lib/tap.ts");
const { FileTries, PostgresTries, TRIES_TABLE } = await import("../agent/lib/tries.ts");

// The lane's own test database.
const lane = createRequire(new URL("../../../packages/lane/package.json", import.meta.url));
const { PGlite } = await import(pathToFileURL(lane.resolve("@electric-sql/pglite")).href);
async function database(): Promise<Sql> {
  const db = new PGlite();
  await makeTables({ query: (text, params) => db.query(text, params) });
  // A write lands late, as it does over a network. One not waited for is missed by the read after it.
  return {
    async query(text, params) {
      if (text.startsWith("INSERT")) await new Promise((r) => setTimeout(r, text.includes("lines_tickets") ? 300 : 60));
      return db.query(text, params);
    },
  };
}

const URL_ = "postgres://made-up";
const connected: string[] = [];
const connect = async (url: string): Promise<Sql> => {
  connected.push(url);
  return { query: async () => ({ rows: [] }) };
};

test("only production reaches the database, whatever an env file holds", async () => {
  for (const extra of [{}, { VERCEL_ENV: "preview" }, { VERCEL_ENV: "development" }, { VERCEL_ENV: "production", LINES_SPIKE: "1" }, { VERCEL_ENV: "production", LINES_DECISION_MODEL: "mock" }]) {
    assert.ok((await openKeep({ DATABASE_URL: URL_, LINES_STORE_DIR: dir, ...extra }, connect)).store instanceof TicketStore, JSON.stringify(extra));
  }
  assert.deepEqual(connected, []);
  assert.ok((await openKeep({ VERCEL_ENV: "production", DATABASE_URL: URL_ }, connect)).store instanceof PostgresStore);
  assert.deepEqual(connected, [URL_]);
});

test("production with no database fails, and says so, in place of keeping files no tap could read", async () => {
  await assert.rejects(openKeep({ VERCEL_ENV: "production", LINES_STORE_DIR: join(dir, "never") }, connect), StoreError);
  assert.equal(existsSync(join(dir, "never")), false);
});

test("the whole Brief runs on Postgres: it posts, takes a tap, undoes one, and asks nothing twice", async () => {
  const store = new PostgresStore(await database());
  useKeep({ store, tries: new FileTries(dir) });
  const posts: any[] = [];
  const send = async (message: any) => (posts.push(message.blocks), { ok: true });
  const held = await postBrief(send);
  const before = posts[0];
  // What the morning run logs on a good run: counts that match the cards, and nothing of an issue's or a person's.
  const header = posts[0][0].text.text as string;
  assert.ok(header.includes(` ${held.issues} issue`), header);
  assert.ok(header.includes(`${held.asking} question`), header);
  if (held.filed > 0) assert.ok(header.includes(`Lines put ${held.filed} label`), header);
  const said = morningSaid(held);
  assert.equal(said, `The morning Brief posted: ${held.issues} issues, ${held.cards} cards, ${held.filed} labels put on by itself, ${held.sureNo} sure no with nothing to do, ${held.asking} questions, ${held.waiting} left for the next.`);
  assert.ok(held.issues > 0 && held.asking > 0 && held.sureNo === 1, said);
  assert.doesNotMatch(said, /#|made-up|sandbox|U0NATE|[A-Z][a-z]+ [a-z]+ when/);
  const cards = (blocks: any[]) => blocks.filter((b) => b.type === "actions").length;
  assert.equal((await store.briefs()).length, 1);

  let now: any[] = before;
  const tap = (actionId: string, value: string) => answerTap({ actionId, value, messageTs: "1.2", userId: "U0NATE", principalId: OWNER }, { channelId: "C0", request: async (op, body: any) => (op === "chat.update" && (now = body.blocks), { ok: true }) });
  const add = before.filter((b: any) => b.type === "actions").flatMap((b: any) => b.elements).find((e: any) => e.text.text.startsWith("Put enhancement on #"));
  await tap(add.action_id, add.value);
  assert.equal(cards(now), cards(before) - 1);
  assert.equal((await store.get(add.value))?.state, "applied");
  const undo = now.find((b) => b.accessory?.action_id === "lines:undo" && b.text.text.includes("#2")).accessory;
  await tap("lines:undo", undo.value);
  assert.equal((await store.get(add.value))?.state, "undone");
  assert.match(JSON.stringify(now), /You took \*enhancement\* off #2/);
  const card = now.findIndex((b) => /^\*Priority of #2\*/.test(b.text?.text ?? ""));
  const leave = now[card + 1].elements.at(-1);
  assert.equal(leave.text.text, "Leave #2 as it is");
  await tap(leave.action_id, leave.value);
  assert.match(JSON.stringify(now), /You left the priority of #2(, [^"]+,)? as it is/);
  assert.deepEqual((await store.labeledCases()).map((c) => c.how), ["undo", "not-this"]);

  await postBrief(send);
  assert.match(JSON.stringify(posts[1]), /No new issues/);
});

test("a database with no tables posts nothing, and the owner is told, in none of its words", async () => {
  const bare = new PGlite();
  useKeep({ store: new PostgresStore({ query: (text, params) => bare.query(text, params) }), tries: new FileTries(dir) });
  const told: string[] = [];
  let posts = 0;
  await briefOnAsk(async () => ((posts += 1), { ok: true }), async (text) => told.push(text));
  assert.equal(posts, 0);
  assert.deepEqual(told, ["The Brief did not post. Mention me with the word brief to try again."]);
});
