// Convert as a lap: what each event makes of it, where the car may be, and what is kept. No page, and no clock but the test's.
import assert from "node:assert/strict";
import { test } from "node:test";

import { cellsOf, drawnAt, FIRST_PACE, mayFlash, type Lap, type LapEvent, lapKeeper, lapNow, lapTime, newLap, onLap, paceOf, rowOf, splitsOf, stepOf, tellerOf, tenths } from "./convert-lap.ts";
import { clockBox, HIGH, lineOf, meet, nameBox, namesOn, trackOf, TRACKS, WIDE } from "./lap-tracks.ts";

const run = (lap: Lap, events: readonly LapEvent[]): Lap => events.reduce<Lap>((l, e) => onLap(l, e) ?? assert.fail("let go"), lap);
const at = (sector: 1 | 2 | 3 | 4, state: LapEvent["state"], ms: number, more: Partial<LapEvent> = {}): LapEvent => ({ sector, state, at: ms, ...more });
const THREE = [at(1, "start", 1000), at(1, "end", 2800), at(2, "start", 2800), at(2, "end", 7600, { splits: { read: 1500, accept: 4, commit: 2900 } }), at(3, "start", 7600), at(3, "end", 9400)];
const storeOf = (kept: Record<string, string> = {}) => {
  const m = new Map(Object.entries(kept));
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

test("four sectors, each done on its own end, and the lap's time is theirs", () => {
  const lap = run(newLap(4), [...THREE, at(4, "start", 9400, { url: "https://github.com/x" }), at(4, "end", 30_000)]);
  assert.deepEqual(lap.secs.map((s) => (s.at === "done" ? s.split : s.at)), [1800, 4800, 1800, 20_600]);
  assert.deepEqual(lap.secs[1], { at: "done", split: 4800, parts: { read: 1500, accept: 4, commit: 2900 } });
  const now = lapNow(lap, 99_999, FIRST_PACE);
  assert.deepEqual([now.at, now.place, now.total], ["finished", 1, 29_000]);
});

test("the car never reaches a sector's line before that sector's answer, however long it takes", () => {
  let lap = run(newLap(4), [at(1, "start", 0)]);
  for (const ms of [0, 10, 2_000, 60_000, 3_600_000]) assert.ok(lapNow(lap, ms, FIRST_PACE).place <= 0.9 / 4 + 1e-9, String(ms));
  assert.ok(lapNow(lap, 2_000, FIRST_PACE).place > lapNow(lap, 500, FIRST_PACE).place, "and it moves");
  assert.ok(Math.abs(lapNow(lap, 2_000, FIRST_PACE).into - 0.9 * (1 - Math.exp(-1))) < 1e-9, "at the pace past laps took");
  lap = run(lap, [at(1, "end", 2_000)]);
  assert.equal(lapNow(lap, 2_000, FIRST_PACE).place, 0.25);
});

test("an event that does not follow from the ones before it changes nothing", () => {
  const lap = run(newLap(4), [at(1, "start", 0)]);
  for (const e of [at(1, "start", 5), at(2, "start", 5), at(2, "end", 5), at(4, "held", 5), at(3, "stopped", 5)]) assert.equal(onLap(lap, e), lap, `${e.sector} ${e.state}`);
  const done = run(newLap(3), THREE);
  assert.equal(onLap(done, at(4, "start", 10_000)), done, "a place with no deploy has no fourth sector");
  assert.equal(lapNow(done, 0, FIRST_PACE).at, "finished");
});

test("a stop in the second sector keeps its reason, and the car and the clock stay where they were", () => {
  const lap = run(newLap(4), [...THREE.slice(0, 3), at(2, "stopped", 4400, { why: "GitHub could not do that." })]);
  const [a, b] = [lapNow(lap, 4400, FIRST_PACE), lapNow(lap, 99_000, FIRST_PACE)];
  assert.deepEqual(a, b);
  assert.deepEqual([a.at, a.done, a.total, a.running], ["stopped", 1, 3400, null]);
  assert.deepEqual(lap.secs[1], { at: "stopped", split: 1600, why: "GitHub could not do that." });
  assert.equal(onLap(lap, at(2, "end", 9000)), lap, "what stopped does not end");
});

test("held for a merge: no time passes, and once merged the lap is let go", () => {
  const lap = run(newLap(4), [...THREE, at(4, "held", 9400, { url: "https://github.com/x/pull/1" })]);
  assert.deepEqual([lapNow(lap, 9_000_000, FIRST_PACE).at, lapNow(lap, 9_000_000, FIRST_PACE).total], ["held", 8400]);
  assert.equal(onLap(lap, at(4, "over", 10_000)), null);
});

test("a step is said to be still going only past one and a half times its pace", () => {
  const lap = run(newLap(4), [at(1, "start", 0)]);
  assert.deepEqual([3_000, 3_001].map((ms) => lapNow(lap, ms, FIRST_PACE).late), [false, true]);
});

test("the words: only a place that commits says so, and the times read as a clock's", () => {
  assert.deepEqual([stepOf(2, 4), stepOf(2, 3), stepOf(4, 4)], ["Accept and commit", "Accept and save", "Deploy"]);
  assert.deepEqual([0, 950, 29_049, 61_200].map(tenths), ["0:00.0", "0:00.9", "0:29.0", "1:01.2"]);
  assert.deepEqual([300, 9_990, 29_400, 59_700, 125_000].map(lapTime), ["0:00.3", "0:09.9", "0:29", "1:00", "2:05"]);
});

test("the server's splits are read from its header, all three or none", () => {
  assert.deepEqual(splitsOf("read;dur=1480.5, accept;dur=3, commit;dur=2900"), { read: 1480.5, accept: 3, commit: 2900 });
  assert.deepEqual(splitsOf('edge;desc="x";dur=9, commit;desc="c";dur="2", read;dur=1, accept;dur=0'), { read: 1, accept: 0, commit: 2 });
  for (const h of [null, undefined, "", "read;dur=1, accept;dur=2", "read;dur=x, accept;dur=2, commit;dur=3", "read, accept, commit", "read;dur=-1, accept;dur=2, commit;dur=3"]) assert.equal(splitsOf(h), undefined, String(h));
});

test("what tells a lap stops the sector it is in, and says nothing between sectors or to no one", () => {
  const heard: LapEvent[] = [];
  const t = tellerOf((e) => heard.push(e), () => 7);
  t.stop("nothing is running");
  t.start(1);
  t.end();
  t.end();
  t.start(2);
  t.stop("No.");
  t.over();
  assert.deepEqual(heard, [at(1, "start", 7), at(1, "end", 7), at(2, "start", 7), at(2, "stopped", 7, { why: "No." }), at(2, "over", 7)]);
  tellerOf(undefined).start(1);
});

test("the pace is the middle one of the last five laps of this place, and only finished ones are kept", () => {
  assert.deepEqual(paceOf([]), FIRST_PACE);
  assert.deepEqual(paceOf([[1, 2, 3, 100], [2, 2, 3, 20], [3, 2, 3, 30]]), [2, 2, 3, 30]);
  const store = storeOf({ laps: "not json" });
  const keep = lapKeeper({ sectors: 3, key: "laps" }, store);
  for (let i = 1; i <= 7; i++) {
    const p = keep.begin("a", "draft-a");
    for (const e of THREE) p.hear({ ...e, at: e.at * i });
  }
  const stopped = keep.begin("a", "draft-a");
  stopped.hear(at(1, "start", 0));
  stopped.hear(at(1, "stopped", 9, { why: "No." }));
  assert.deepEqual(JSON.parse(store.m.get("laps")!), [3, 4, 5, 6, 7].map((i) => [1800 * i, 4800 * i, 1800 * i]));
  assert.deepEqual([...store.m.entries()].filter(([k]) => k !== "laps"), [["laps.turn", "8"]], "nothing else is kept, but whose turn it is of the tracks");
  assert.deepEqual(keep.now()[0]?.pace.slice(0, 3), [9000, 24_000, 9000]);
});

test("a later press of a rule takes the lap's place, and what the earlier one hears then is not shown", () => {
  const keep = lapKeeper({ sectors: 4, key: "laps" }, storeOf());
  const first = keep.begin("a", "draft-a");
  assert.equal(first.began(), false);
  for (const e of [...THREE, at(4, "start", 9400)]) first.hear(e);
  const other = keep.begin("b", "draft-b");
  other.hear(at(1, "start", 10_000));
  assert.deepEqual(keep.now().map((r) => r.id), ["a", "b"], "two rules, two laps");
  const second = keep.begin("a", "rule:a");
  second.hear(at(1, "start", 11_000));
  first.hear(at(4, "end", 12_000));
  first.says("Old.");
  first.drop();
  assert.deepEqual(keep.now().map((r) => [r.id, r.lap.secs[0]!.at, r.says]), [["b", "runs", null], ["a", "runs", null]]);
  keep.drop("b");
  assert.deepEqual(keep.now().map((r) => r.id), ["a"]);
});

test("a lap arrives once, when its rule is first in Rules", () => {
  const keep = lapKeeper({ sectors: 4, key: "laps" }, storeOf());
  const p = keep.begin("a", "draft-a");
  for (const e of THREE.slice(0, 5)) p.hear(e);
  assert.equal(keep.arrives("a"), false);
  p.hear(THREE[5]!);
  assert.deepEqual([keep.arrives("a"), keep.arrives("a")], [true, false]);
});

test("the row it shows on: the draft's, then the rule's own, and none where neither is there", () => {
  const item = (key: string, state: string, id = "a") => ({ key, state, rule: { id } });
  const [draft, rule, other] = [item("draft-1", "draft"), item("rule:a", "accepted"), item("draft-2", "draft")];
  assert.equal(rowOf({ id: "a", key: "draft-1" }, [rule, other, draft]), "draft-1");
  assert.equal(rowOf({ id: "a", key: "draft-1" }, [other, rule]), "rule:a", "never another draft of the same name");
  assert.equal(rowOf({ id: "a", key: "sent:9" }, [rule, other]), "draft-2", "one sent by another is taken in under a new key");
  assert.equal(rowOf({ id: "a", key: "draft-1" }, [item("rule:b", "accepted", "b")]), null);
});

test("it is drawn twice a second from the press, and the clock and the running split step together", () => {
  const lap = run(newLap(4), [at(1, "start", 1_230)]);
  assert.deepEqual([1_230, 1_729, 1_730, 2_900, 1_000].map((ms) => drawnAt(lap, ms) - 1_230), [0, 0, 500, 1_500, 0]);
  const two = run(lap, [at(1, "end", 3_000), at(2, "start", 3_000)]);
  const now = lapNow(two, drawnAt(two, 3_100), FIRST_PACE);
  assert.deepEqual([now.clock, now.running, now.place], [1_500, 0, 0.25], "a sector that began between two drawings has not run yet");
  assert.equal(lapNow(run(two, [at(2, "end", 4_000), at(3, "start", 4_000), at(3, "end", 5_000), at(4, "start", 5_000), at(4, "end", 6_230)]), 0, FIRST_PACE).clock, 5_000);
});

test("the board's cells: one at least once a sector runs, never the last before it is done, then all, solid", () => {
  const lap = run(newLap(4), [at(1, "start", 0)]);
  const cells = (l: Lap, n: 1 | 2 | 3 | 4, ms: number) => Object.values(cellsOf(l, n, lapNow(l, ms, FIRST_PACE)));
  assert.deepEqual([cells(lap, 1, 0), cells(lap, 1, 2_000), cells(lap, 1, 3_600_000), cells(lap, 2, 2_000)], [[0, 1], [0, 10], [0, 15], [0, 0]]);
  const two = run(lap, [at(1, "end", 2_000), at(2, "start", 2_000), at(2, "stopped", 7_000, { why: "No." })]);
  assert.deepEqual([cells(two, 1, 0), cells(two, 2, 0), cells(two, 3, 0)], [[16, 0], [0, 10], [0, 0]]);
  const held = run(newLap(4), [...THREE, at(4, "held", 9400)]);
  assert.deepEqual(cells(held, 4, 99_000), [0, 0]);
});

test("the board flashes three times in any one second at most", () => {
  const before: number[] = [];
  for (let t = 0; t <= 3_000; t += 100) if (mayFlash(before, t)) before.push(t);
  assert.deepEqual(before, [0, 100, 200, 1_000, 1_100, 1_200, 2_000, 2_100, 2_200, 3_000]);
  for (const t of before) assert.ok(before.filter((x) => x > t - 1_000 && x <= t).length <= 3);
});

test("the tracks: sixteen, each closed and inside its box, each in turn, and then the first again", () => {
  assert.equal(TRACKS.length, 16);
  assert.equal(new Set(TRACKS.map((t) => t.name)).size, 16);
  for (const { name, place, path } of TRACKS) {
    assert.match(path, /^M[\d.]+ [\d.]+( L[\d.]+ [\d.]+)+ Z$/, name);
    assert.ok(place, name);
    assert.doesNotMatch(`${name} ${place}`, /F1|Formula/, name);
    const line = lineOf(path);
    assert.deepEqual(line.at(0), line.at(1), `${name} is closed`);
    for (let i = 0; i <= 200; i++) {
      const p = line.at(i / 200);
      // Room for the line's own width and the car, all round.
      assert.ok(p.x >= 8 && p.x <= WIDE - 8 && p.y >= 8 && p.y <= HIGH - 8, `${name} at ${i / 200}: ${p.x}, ${p.y}`);
    }
  }
  assert.deepEqual([0, 1, 15, 16, 33].map((n) => TRACKS.indexOf(trackOf(n))), [0, 1, 15, 0, 1]);
  assert.deepEqual(lineOf("M0 0 L10 0 L10 10 L0 10 Z").at(0.625), { x: 5, y: 10 });
  const store = storeOf();
  const keep = lapKeeper({ sectors: 4, key: "laps" }, store);
  const turn = () => {
    const p = keep.begin("a", "draft-a");
    p.hear(at(1, "start", 0));
    return keep.now()[0]!.turn;
  };
  assert.deepEqual([turn(), turn()], [0, 1]);
  // Kept on the device, so it goes on from there after a reload; what is not a turn begins again.
  assert.equal(lapKeeper({ sectors: 4, key: "laps" }, store) && store.m.get("laps.turn"), "2");
  store.m.set("laps.turn", "nonsense");
  assert.equal(turn(), 0);
});

test("on every track each sector's name is on its own sector, inside the map, and apart from the others and from the clock", () => {
  const moved: string[] = [];
  for (const { name, path } of TRACKS)
    for (const sectors of [3, 4]) {
      const line = lineOf(path);
      const names = namesOn(line, sectors);
      names.forEach((p, i) => {
        assert.ok(p.part > i / sectors && p.part < (i + 1) / sectors, `${name}: S${i + 1} left its sector`);
        const on = line.at(p.part);
        assert.ok(Math.abs(on.x - p.x) < 1e-9 && on.y - p.y <= 7 + 1e-9, `${name}: S${i + 1} stands over its line`);
        const b = nameBox(p);
        assert.ok(b.left >= 0 && b.right <= WIDE && b.top >= 0 && b.bottom <= HIGH, `${name}: S${i + 1} is cut off`);
        assert.equal(meet(b, clockBox), false, `${name}: S${i + 1} is under the clock`);
        for (const [j, o] of names.entries()) if (j < i) assert.equal(meet(b, nameBox(o)), false, `${name}: S${i + 1} on S${j + 1}`);
        if (sectors === 4 && Math.abs(p.part - (i + 0.5) / sectors) > 1e-9) moved.push(`${name}: S${i + 1}`);
      });
    }
  // Only those that had to move did.
  assert.deepEqual(moved, ["Circuit de Monaco: S4", "Suzuka International Racing Course: S3", "Autódromo José Carlos Pace - Interlagos: S4", "Jeddah Corniche Circuit: S3"]);
});
