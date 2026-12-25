// Cuts the line to the database at one moment, and says what each question then heard. It runs in a process of its own, since what a cut
// connection can do is end the process. The database is a real Postgres in memory, and the pool is Lines' own, as production has it.
//
//   node test/cut-connection.mjs connect   in the middle of a question on a connection someone took, as Better Auth asks
//   node test/cut-connection.mjs tables    as Lines makes its tables
//   node test/cut-connection.mjs idle      while the pool holds it and no one asks anything
import { connect, createServer } from "node:net";

import { postgresHere, WHO } from "../scripts/postgres-here.mjs";
import { thePool } from "../agent/lib/store.ts";

const how = process.argv[2];
const ASKED = "select 'the one that is cut' as said";
const here = await postgresHere();
const lines = new Set();
let opened = 0;
/** The words a question is cut at, before the database hears them. */
let at = how === "tables" ? "to_regclass" : null;
const gate = createServer((line) => {
  opened += 1;
  lines.add(line);
  const on = connect(Number(new URL(here.url).port), "127.0.0.1");
  on.on("error", () => {}).pipe(line);
  line.on("error", () => {}).on("close", () => { lines.delete(line); on.destroy(); });
  line.on("data", (data) => {
    if (at === null || !data.includes(at)) return void on.write(data);
    at = null;
    line.destroy();
  });
});
await new Promise((ready) => gate.listen(0, "127.0.0.1", ready));
const pool = thePool({ VERCEL_ENV: "production", DATABASE_URL: `postgres://${WHO}@127.0.0.1:${gate.address().port}/postgres` });
const log = [];
console.error = (...words) => void log.push(words.join(" "));

async function ask() {
  if (how !== "connect") return await pool.query(ASKED);
  const client = await pool.connect();
  try {
    return await client.query(ASKED);
  } finally {
    client.release();
  }
}
const heard = () => ask().then(({ rows }) => rows[0].said, (error) => `refused: ${error.message}`);

if (how !== "tables") await pool.query("select 1");
if (how === "connect") at = "the one that is cut";
if (how === "idle") for (const line of lines) line.destroy();
const first = how === "idle" ? null : await heard();
// Long enough for the cut to be heard where no question waits on it.
await new Promise((soon) => setTimeout(soon, 100));
const before = opened;
const next = await heard();
process.stdout.write(`${JSON.stringify({ first, next, another: opened - before, log })}\n`);
process.exit(0);
