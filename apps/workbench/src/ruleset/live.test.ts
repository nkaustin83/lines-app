// Lines is updating: what a rule's row says from a press until the running Lines holds it, and how long a race waits. No clock is real.
import assert from "node:assert/strict";
import { test } from "node:test";

import { liveWatch, liveWords, RACE_WAITS_MS, raceWaitsUntil, SLOW_MS } from "./live.ts";

const setUp = (answers: (readonly string[] | null)[]) => {
  let now = 1_000_000;
  const waits: (() => void)[] = [];
  let changes = 0;
  const watch = liveWatch({ ask: async () => (answers.length > 1 ? answers.shift()! : answers[0]!), changed: () => void changes++, now: () => now, wait: () => new Promise((r) => void waits.push(r)) });
  const tick = async (ms = 5_000) => {
    now += ms;
    waits.shift()?.();
    for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
  };
  return { watch, tick, waiting: () => waits.length, changes: () => changes, now: () => now };
};
const none = () => null;

test("after a press, the rule is updating until the running Lines holds it, then it is live, and no one asks any more", async () => {
  const { watch, tick, waiting, changes } = setUp([["is-bug"], null, []]);
  watch.pressed("is-bug");
  watch.read(["is-bug"], none);
  assert.equal(watch.of("is-bug")?.at, "updating");
  await tick();
  assert.equal(watch.of("is-bug")?.at, "updating");
  await tick();
  assert.equal(watch.of("is-bug")?.at, "updating", "no answer changes nothing");
  await tick();
  assert.equal(watch.of("is-bug")?.at, "live");
  assert.deepEqual([waiting(), changes()], [0, 3]);
  // An old server may answer once more. What was live stays live, until something new is pressed.
  watch.read(["is-bug"], none);
  assert.equal(watch.of("is-bug")?.at, "live");
  watch.pressed("is-bug");
  watch.read(["is-bug"], none);
  assert.equal(watch.of("is-bug")?.at, "updating");
});

test("another rule's change says nothing of this one, and where nothing is known, nothing is said", () => {
  const { watch, waiting } = setUp([[]]);
  watch.read(["other"], none);
  assert.equal(watch.of("is-bug"), undefined);
  const quiet = setUp([null]);
  for (const b of [null, undefined, []]) quiet.watch.read(b, none);
  assert.deepEqual([quiet.waiting(), waiting()], [0, 1]);
  assert.equal(raceWaitsUntil(undefined), null);
});

test("one that does not come is said to be late, and one long behind when the page opens is late at once", async () => {
  const { watch, tick, waiting, now } = setUp([["a"]]);
  watch.read(["a"], () => now());
  await tick(SLOW_MS + 1);
  assert.equal(watch.of("a")?.at, "slow");
  assert.equal(waiting(), 0);
  watch.read(["old"], () => now() - SLOW_MS - 1);
  assert.equal(watch.of("old")?.at, "slow");
  assert.equal(raceWaitsUntil(watch.updating()), null, "a race never waits on a deploy that did not come");
});

test("a race waits three minutes at most, from the change itself and never from a clock ahead of this one", () => {
  const { watch, now } = setUp([["a"]]);
  watch.read(["a"], () => now() - 60_000);
  assert.equal(raceWaitsUntil(watch.updating()), now() - 60_000 + RACE_WAITS_MS);
  watch.read(["b"], () => now() + 60_000);
  assert.equal(raceWaitsUntil(watch.updating()), now() + RACE_WAITS_MS);
});

test("a race waits for any rule's change, the newest, and says whose; once that is in it waits for none", async () => {
  const { watch, tick, now } = setUp([["urgency"], []]);
  assert.equal(watch.updating(), null);
  // is-bug is raced. Its own change is on its way, and then the owner accepts urgency: that deploy could cut the race off too.
  watch.read(["is-bug", "urgency"], (id) => now() - (id === "is-bug" ? 100_000 : 20_000));
  assert.deepEqual(watch.updating(), { rule: "urgency", since: now() - 20_000 });
  await tick();
  assert.deepEqual([watch.of("is-bug")?.at, watch.updating()?.rule], ["live", "urgency"], "its own is in, and the other is still waited for");
  await tick();
  assert.equal(watch.updating(), null);
});

test("asked to look, it asks at once and not at its next turn, and with nothing on its way it asks no one", async () => {
  const { watch, tick, changes, waiting } = setUp([[]]);
  await watch.look();
  assert.equal(changes(), 0);
  watch.read(["is-bug"], none);
  await watch.look();
  assert.deepEqual([watch.of("is-bug")?.at, changes()], ["live", 1]);
  await tick();
  assert.deepEqual([changes(), waiting()], [1, 0], "its own turn then has nothing to ask");
});

test("the words: no time is promised, and only a signed rule that runs may be asked", () => {
  const at = (a: "updating" | "live" | "slow") => ({ at: a, since: 0 });
  assert.equal(liveWords(at("updating"), "is-bug", { signed: true, runs: true, mine: true }), "Lines is updating with this change. You can keep working.");
  assert.equal(liveWords(at("live"), "is-bug", { signed: true, runs: true, mine: true }), "is-bug is live. Your coding agent can ask it now.");
  assert.equal(liveWords(at("live"), "is-bug", { signed: false, runs: true, mine: true }), "is-bug is live.");
  assert.equal(liveWords(at("live"), "is-bug", { signed: false, runs: true, mine: true, asked: true }), "is-bug is live. Your coding agent can ask it once you sign its lines.");
  assert.equal(liveWords(at("live"), "is-bug", { signed: true, runs: false, mine: true }), "Lines has this change now.");
  assert.doesNotMatch(liveWords(at("slow"), "x", { signed: true, runs: true, mine: true })!, /\d/);
  assert.equal(liveWords(undefined, "x", { signed: true, runs: true, mine: true }), null);
});

test("by pull request, a change counts from when it is first seen on the branch, and never from the press, which may be long before the merge", async () => {
  let kept: unknown = null;
  const seen = { read: () => kept, keep: (v: unknown) => void (kept = JSON.parse(JSON.stringify(v))) };
  let now = 1_000_000_000;
  const open = () => liveWatch({ ask: async () => null, changed() {}, seen, now: () => now, wait: () => new Promise(() => {}) });
  const pressed = now - 12 * 60_000;
  let page = open();
  // Merged twelve minutes after the press. By the press it would be late at once, and the race would not wait at all.
  page.read(["is-bug"], () => pressed, true);
  assert.deepEqual(page.of("is-bug"), { at: "updating", since: now });
  assert.equal(raceWaitsUntil(page.updating()), now + RACE_WAITS_MS);
  // A reload does not start its clock again, so one that never comes is said to be late.
  const first = now;
  now += 4 * 60_000;
  page = open();
  page.read(["is-bug"], () => pressed, true);
  assert.deepEqual(page.of("is-bug"), { at: "updating", since: first });
  assert.ok(raceWaitsUntil(page.updating())! < now, "its three minutes are over");
  now = first + SLOW_MS + 1;
  page.read(["is-bug"], () => pressed, true);
  assert.equal(page.of("is-bug")?.at, "slow");
  page.read([], () => pressed, true);
  assert.equal(page.of("is-bug")?.at, "live");
  // An old server may answer once more. It stays live on this page, until a new yes is merged.
  page.read(["is-bug"], () => pressed, true);
  assert.equal(page.of("is-bug")?.at, "live");
  now += 60_000;
  page.read(["is-bug"], () => now - 30_000, true);
  assert.deepEqual(page.of("is-bug"), { at: "updating", since: now });
  // What was kept badly is as if none was.
  kept = { "is-bug": { yes: "x" }, b: null };
  page = open();
  page.read(["is-bug"], () => pressed, true);
  assert.equal(page.of("is-bug")?.since, now);
});
