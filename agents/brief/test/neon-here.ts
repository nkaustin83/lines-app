// Neon, for a test: its own driver, with the HTTP call it makes answered from a Postgres in memory. It can fall silent, as the real one may:
// a question is then never done, or it is done and its answer never comes. Which of the two it was, no one who asked can tell.
import type { TestContext } from "node:test";

import { neonConfig } from "@neondatabase/serverless";

// @ts-expect-error A script, with no types of its own.
const { PGlite, WHO } = await import("../scripts/postgres-here.mjs");

export type Mood = "answers" | "late" | "silent" | "lost" | "begun" | "down" | "unreached";
type Asked = { query: string; params: unknown[] };

export async function neonHere(t: TestContext) {
  const db = new PGlite();
  await db.waitReady;
  const as = (v: string) => v;
  const one = async (on: { query: typeof db.query }, { query, params }: Asked) => {
    const got = await on.query(query, params, { rowMode: "array", parsers: Object.fromEntries([16, 20, 23, 25, 114, 1043, 3802].map((oid) => [oid, as])) });
    return { fields: got.fields, rows: got.rows, rowCount: got.rows.length, command: "SELECT", rowAsArray: true };
  };
  let transactions = 0;
  const here = {
    url: `postgres://${WHO}@ep-made-up.us-east-2.aws.neon.tech/neondb?sslmode=require`,
    db,
    /** Each address asked. */
    asked: [] as string[],
    /** Each statement sent, whether or not it was done. A transaction's are one. */
    sent: [] as string[],
    transactions: () => transactions,
    /** What becomes of a statement. */
    mood: (_text: string): Mood => "answers",
  };
  const before = neonConfig.fetchFunction;
  neonConfig.fetchFunction = async (url: string, init: { body: string; signal?: AbortSignal }) => {
    here.asked.push(String(url));
    const sent = JSON.parse(init.body) as Asked | { queries: Asked[] };
    const text = "queries" in sent ? sent.queries.map((q) => q.query).join(";\n") : sent.query;
    here.sent.push(text);
    const mood = here.mood(text);
    if (mood === "unreached") throw Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }) });
    if (mood === "down") return new Response("made up words of a front door", { status: 502 });
    const answer = async () => {
      try {
        // A transaction, as Neon's driver sends one: every statement in one call, all or none.
        if ("queries" in sent) {
          transactions += 1;
          return Response.json({ results: await db.transaction(async (tx: { query: typeof db.query }) => { const out = []; for (const q of sent.queries) out.push(await one(tx, q)); return out; }) });
        }
        return Response.json(await one(db, sent));
      } catch (error) {
        return Response.json({ message: (error as Error).message, code: (error as { code?: string }).code }, { status: 400 });
      }
    };
    if (mood === "late") await new Promise((soon) => setTimeout(soon, 9_000));
    if (mood === "answers" || mood === "late") return await answer();
    // An answer that begins and never ends, until whoever asked gives it up.
    if (mood === "begun") return new Response(new ReadableStream({ start: (body) => init.signal?.addEventListener("abort", () => body.error(init.signal!.reason)) }));
    if (mood === "lost") await answer();
    // As fetch does: nothing, until whoever asked gives it up.
    return await new Promise((_, no) => init.signal?.addEventListener("abort", () => no(init.signal!.reason)));
  };
  t.after(async () => {
    neonConfig.fetchFunction = before;
    await db.close();
  });
  return here;
}
