// What Lines says where Slack has the Brief and the database gives no answer to keeping it, and where the morning cannot read whether it is
// on. The Brief is the whole one, on made-up issues with the mock model. Its store is reached by Neon's own driver, answered from a Postgres
// in memory that can fall silent, and the clock is the test's own.
import assert from "node:assert/strict";
import { createServer, type AddressInfo } from "node:net";
import { beforeEach, test, type TestContext } from "node:test";

import "./agent-imports.ts";
import { seconds } from "./clock.ts";
import { neonHere, type Mood } from "./neon-here.ts";
import { tempFolder } from "./temp.ts";

import { forgetSettings } from "../../../apps/workbench/server/settings.ts";
// @ts-expect-error A script, with no types of its own.
const { postgresHere, WHO } = await import("../scripts/postgres-here.mjs");

const SPIKE = { LINES_SPIKE: "1", LINES_DECISION_MODEL: "mock", LINES_OWNER: "slack:T0LINES:U0NATE", LINES_STORE_DIR: tempFolder("lines-kept-") };
Object.assign(process.env, SPIKE);
delete process.env["GITHUB_API_BASE_URL"];
const { openKeep, useKeep } = await import("../agent/lib/store.ts");
const { briefOnAsk, postBrief } = await import("../agent/lib/post.ts");

const POSTED = "The Brief posted, but Lines could not keep it. The next one may ask the same again.";
const MAY_BE = "The Brief posted, but it may not be kept. The next one may ask the same again.";
const SAVE = /INSERT INTO lines_briefs/;

let posts = 0;
let told: string[] = [];
const send = async () => ((posts += 1), { ok: true });
const ask = () => briefOnAsk(send, async (text) => told.push(text));
beforeEach(() => {
  posts = 0;
  told = [];
});
let made = 0;
/** A store of its own at Neon, and how each save of a Brief goes, first to last; after those, each is answered. */
async function store(t: TestContext, ...saves: Mood[]) {
  const here = await neonHere(t);
  const keep = await openKeep({ VERCEL_ENV: "production", DATABASE_URL: here.url.replace("made-up.us", `made-up-kept-${(made += 1)}.us`) });
  useKeep(keep);
  // One Brief is there from before, of another day.
  await keep.store.saveBrief({ at: "2026-12-01T14:00:00.000Z", repo: "made-up/sandbox", cards: [], waiting: 0 });
  here.sent.length = 0;
  here.mood = (text) => (SAVE.test(text) ? (saves.shift() ?? "answers") : "answers");
  return { here, store: keep.store, saves: () => here.sent.filter((text) => SAVE.test(text)).length };
}
function logged(t: TestContext): string[] {
  const said: string[] = [];
  for (const at of ["error", "log"] as const) t.mock.method(console, at, (...words: unknown[]) => void said.push(words.map(String).join(" ")));
  return said;
}

test("Slack has the Brief, and the save gets no answer once: it is saved again, and no one is told anything", async (t) => {
  const { store: kept, saves } = await store(t, "silent");
  const waited = await seconds(t, ask);
  assert.deepEqual([posts, told, (await kept.briefs()).length, saves()], [1, [], 2, 2]);
  assert.ok(waited <= 20, `${waited} seconds`);
});

test("the save was done and its answer was lost: Lines looks first, finds the Brief, and does not save it twice", async (t) => {
  const { store: kept, saves } = await store(t, "lost");
  await seconds(t, ask);
  assert.deepEqual([posts, told, (await kept.briefs()).length, saves()], [1, [], 2, 1]);
});

test("the database stays silent: after about a minute the one who asked is told that it posted and may not be kept, and never that it did not post", async (t) => {
  const said = logged(t);
  const { here, store: kept } = await store(t);
  let silent = false;
  here.mood = (text) => ((silent ||= SAVE.test(text)) ? "silent" : "answers");
  const waited = await seconds(t, ask);
  assert.deepEqual([posts, told], [1, [MAY_BE]]);
  assert.ok(waited > 30 && waited <= 60, `${waited} seconds`);
  assert.deepEqual(said, [`${MAY_BE} NoAnswerError`]);
  // The next one is not stuck behind it, and asks again, as was said.
  here.mood = () => "answers";
  told = [];
  await ask();
  assert.deepEqual([posts, told, (await kept.briefs()).length], [2, [], 2]);
});

test("a database that answers late, and never the save: no more saves begin once a minute is nearly up", async (t) => {
  logged(t);
  const { here, saves } = await store(t);
  let kept = false;
  here.mood = (text) => (SAVE.test(text) ? ((kept = true), "silent") : kept ? "late" : "answers");
  const waited = await seconds(t, ask);
  assert.deepEqual([told, saves()], [[MAY_BE], 3]);
  assert.ok(waited <= 60, `${waited} seconds`);
});

test("the morning's own run fails with the same words, and never says that the Brief did not post", async (t) => {
  const { here } = await store(t);
  here.mood = (text) => (SAVE.test(text) ? "down" : "answers");
  let failed: Error | undefined;
  await seconds(t, () => postBrief(send).catch((error: Error) => void (failed = error)));
  assert.deepEqual([posts, failed?.name, failed?.message], [1, "BriefNotKeptError", MAY_BE]);
});

test("the save was done, its answer was lost, and the database stays silent: it is there, and no one is told that it is not", async (t) => {
  logged(t);
  const { here, store: kept } = await store(t);
  let silent = false;
  here.mood = (text) => (silent ? "silent" : SAVE.test(text) ? ((silent = true), "lost") : "answers");
  await seconds(t, ask);
  assert.deepEqual([posts, told], [1, [MAY_BE]]);
  here.mood = () => "answers";
  assert.equal((await kept.briefs()).length, 2);
});

test("the database answers each save with an error: it is not there, and that is said, also where the first save got no answer and a look since did not find it, or where it falls silent after", async (t) => {
  for (const [first, then] of [["answers", "answers"], ["silent", "answers"], ["answers", "silent"]] as const) {
    posts = 0;
    told = [];
    const said = logged(t);
    const { here, store: kept, saves } = await store(t, first);
    await here.db.exec("ALTER TABLE lines_briefs ADD CONSTRAINT made_up CHECK (false) NOT VALID");
    const mood = here.mood;
    here.mood = (text) => (then === "silent" && saves() > 0 && !SAVE.test(text) ? "silent" : mood(text));
    await seconds(t, ask);
    assert.deepEqual([posts, told, said, saves()], [1, [POSTED], [`${POSTED} ${then === "silent" ? "NoAnswerError" : "NeonDbError"}`], then === "silent" ? 1 : 4], `${first}, then ${then}`);
    here.mood = () => "answers";
    assert.equal((await kept.briefs()).length, 1, "the one from before");
    t.mock.reset();
  }
});

test("the database is silent before the Brief is made: it did not post, nothing is asked or posted, and that is said within 10 seconds", async (t) => {
  logged(t);
  const { here } = await store(t);
  here.mood = () => "silent";
  const DID_NOT = "The Brief did not post. Mention me with the word brief to try again.";
  assert.equal(await seconds(t, ask), 10);
  assert.deepEqual([posts, told], [0, [DID_NOT]]);
  // Slack's route may have waited out the settings just before, so where a silence was heard a moment ago it is given less.
  assert.equal(await seconds(t, ask, 11), 5);
  assert.deepEqual([posts, told], [0, [DID_NOT, DID_NOT]]);
  here.mood = () => "answers";
  await ask();
  assert.deepEqual([posts, told.length], [1, 2]);
});

test("the morning says that it is off only where it could read that: a copy that could not read its settings says so", async (t) => {
  for (const name of Object.keys(SPIKE)) delete process.env[name];
  const was = { ...process.env };
  t.after(() => {
    for (const name of ["VERCEL_ENV", "DATABASE_URL", "LINES_MORNING"]) if (was[name] === undefined) delete process.env[name]; else process.env[name] = was[name];
    Object.assign(process.env, SPIKE);
    forgetSettings();
  });
  const said = logged(t);
  const { default: morning } = await import("../agent/schedules/morning-brief.ts");
  const run = async () => { said.length = 0; await (morning as unknown as { run(): Promise<void> }).run(); return said.filter((line) => /morning/.test(line)); };
  const OFF = "The morning Brief is off. Set LINES_MORNING to 1 to turn it on.";
  const UNREAD = "Lines could not read its settings, so it does not know whether the morning Brief is on. No Brief was made.";

  const here = await postgresHere();
  t.after(() => here.close());
  Object.assign(process.env, { VERCEL_ENV: "production", DATABASE_URL: here.url, BETTER_AUTH_SECRET: "a made-up Secret 4 the tests, long enough" });
  forgetSettings();
  assert.deepEqual(await run(), [OFF], "read, and not on");

  // A database that takes no one.
  const server = createServer((socket) => socket.destroy());
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  t.after(() => server.close());
  process.env["DATABASE_URL"] = `postgres://${WHO}@127.0.0.1:${(server.address() as AddressInfo).port}/postgres`;
  forgetSettings();
  assert.deepEqual(await run(), [UNREAD]);
  process.env["LINES_MORNING"] = "0";
  forgetSettings();
  assert.deepEqual(await run(), [OFF], "set on Vercel, which always wins, so there was nothing to read");
  process.env["LINES_MORNING"] = "1";
  forgetSettings();
  await assert.rejects(run(), { message: "Lines could not read its settings, so it does not know where to post. No Brief was made." });

  delete process.env["DATABASE_URL"];
  await assert.rejects(run(), { message: "Set LINES_BRIEF_CHANNEL to a channel's id, and SLACK_BOT_TOKEN." }, "with no database there is nothing more to read");
});
