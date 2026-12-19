// What a press of Convert tells its lap, through the door Rules has on the web, in a folder, and in the lab. GitHub, the server and the
// deploy are made up, and each answers only when the test says so.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { emptyRule } from "../drafts/rule-draft.ts";
import { labDoor } from "../lab/lab-door.ts";
import type { LapEvent } from "./convert-lap.ts";
import { placeOf } from "./folder.ts";
import { SLOW_MS } from "./live.ts";
import { madeUpFolder, yesesFor } from "./made-up-folder.ts";
import { type DeployAt, type OpenPull, Refused, type Went } from "./place.ts";
import { readRuleset } from "./read.ts";
import { rulesDoor } from "./rules-door.ts";

const TYPE = JSON.stringify({ ...JSON.parse(readFileSync(new URL("../../../../rules/type/rule.json", import.meta.url), "utf8")), acceptedBy: "nate", acceptedAt: "2026-12-08T10:00:00-06:00" });
const NATE = { kind: "person", id: "nate", name: "Nate" } as const;
const rule = { ...emptyRule("A test"), id: "stale", question: "Pick whether this GitHub issue is stale.", options: [{ id: "stale", sentence: "Old." }, { id: "not-stale", sentence: "New." }] };
const labels = { project: "eve", workflow: "new-issues", type: "flag", tags: [] };
const URL_ = "https://github.com/nate/lines/commit/c1";
const SAVED = "stale is in Rules, accepted, and saved in nate/lines on GitHub.";
const storeOf = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const settle = async () => {
  for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r));
};
/** What was heard, without its times: "1 start", and the rest where there is any. */
const told = (heard: readonly LapEvent[]) => heard.map(({ sector, state, why, url, splits }) => [`${sector} ${state}`, ...(why ?? url ?? splits ? [why ?? url ?? splits] : [])]);
const THROUGH = [["1 start"], ["1 end"], ["2 start"], ["2 end"], ["3 start"], ["3 end"]];

const onGitHub = async (how: { via?: "commit" | "pr"; splits?: Went["splits"]; known?: boolean; /** The rules are in a repo that is not this Lines' own. */ away?: boolean } = {}) => {
  const files: Record<string, string> = { "rules/type/rule.json": TYPE };
  const at = { behind: [] as string[], deploy: "waits" as DeployAt, pulls: [] as OpenPull[], fails: null as Error | null, refuses: null as Error | null, asks: 0, landed: [] as string[], accepts: how.via !== "pr" };
  let heard = () => {};
  const waits: (() => void)[] = [];
  const accept = () => {
    files["rules/stale/rule.json"] = JSON.stringify({ ...rule, acceptedBy: "nate", acceptedAt: new Date().toISOString() });
    files["rules/stale/labels.json"] = JSON.stringify({ kind: "lines-rule-labels", version: 1, ...labels });
    at.behind = ["stale"];
  };
  const door = rulesDoor({
    built: await readRuleset({ ...files, ...(await yesesFor(TYPE)) }, null, "nate"),
    me: NATE,
    owner: "nate",
    store: storeOf(),
    drafter: "Nate, by hand",
    wait: () => new Promise((r) => void waits.push(r)),
    host: {
      line: () => ({ says: "", press: null }),
      pressed: async () => {},
      listen: (h) => void (heard = h),
      behind: async () => (at.asks++, how.known === false ? null : at.behind),
      deploy: () => at.deploy,
      landed: (commit) => void at.landed.push(commit),
      place: {
        waits: () => how.via === "pr",
        read: async () => {
          if (at.fails) throw at.fails;
          const all = { ...files, ...(await yesesFor(...Object.entries(files).flatMap(([p, t]) => (p.endsWith("/rule.json") ? [t] : [])))) };
          return { files: all, answers: null, behind: how.known === false || how.away ? null : at.behind, pulls: at.pulls, ...(how.away ? { elsewhere: { kept: "nate/rules", own: "nate/lines" } } : {}) };
        },
        convert: async (d, _at, went) => {
          if (at.refuses) throw at.refuses;
          if (at.accepts) accept();
          else at.pulls = [{ rule: d.rule.id, kind: "accepted", url: URL_ }];
          went?.({ at: "c1", url: URL_, via: how.via ?? "commit", splits: how.splits });
          return SAVED;
        },
        press: async () => "Off.",
      },
    },
  });
  await door.refresh();
  const heardOf: LapEvent[] = [];
  const convert = () => door.convert(door.start(rule, labels), (e) => heardOf.push(e));
  /** The deploy's own watch, or the row's next turn. */
  const says = async (deploy: DeployAt) => {
    at.deploy = deploy;
    heard();
    await settle();
  };
  const turn = async () => {
    for (const w of waits.splice(0)) w();
    await settle();
  };
  return { door, at, convert, heard: heardOf, says, turn, accept, row: () => door.now().items.find((i) => i.key === "rule:stale") };
};

test("on the web, four sectors: each around its own step, with the server's times on the second and the commit on the fourth", async () => {
  const splits = { read: 1500, accept: 4, commit: 2900 };
  const { door, convert, heard } = await onGitHub({ splits });
  assert.deepEqual([door.lap?.sectors, (await convert()).outcome], [4, "done"]);
  assert.deepEqual(told(heard), [["1 start"], ["1 end"], ["2 start"], ["2 end", splits], ["3 start"], ["3 end"], ["4 start", URL_]]);
  assert.ok(heard.every((e, i) => i === 0 || e.at >= heard[i - 1]!.at));
});

test("rules kept in another repo: three sectors, since no deploy of this Lines carries them, and Rules knows where they are and where its own are", async () => {
  const { door, convert, heard, row } = await onGitHub({ away: true });
  assert.deepEqual([door.lap?.now?.(), (await convert()).outcome, told(heard)], [3, "done", THROUGH]);
  assert.deepEqual([door.now().elsewhere, door.now().updating, row()?.live], [{ kept: "nate/rules", own: "nate/lines" }, null, undefined]);
  // By pull request it is held at the fourth, with the link, as anywhere.
  const pr = await onGitHub({ away: true, via: "pr" });
  await pr.convert();
  assert.deepEqual([pr.door.lap?.now?.(), pr.heard.at(-1)?.sector, pr.heard.at(-1)?.state], [4, 4, "held"]);
  const own = await onGitHub();
  assert.deepEqual([own.door.lap?.now?.(), own.door.now().elsewhere], [4, null]);
});

test("the lap ends on the row's own truth: the deploy's word alone does not end it, and asks at once, once, what the running build holds", async () => {
  const { at, convert, heard, says, row } = await onGitHub();
  await convert();
  const before = at.asks;
  await says("live");
  assert.equal(at.asks, before + 1, "asked at once, and never over and over while the answer is still no");
  assert.deepEqual([heard.at(-1)?.state, row()?.live?.at], ["start", "updating"]);
  at.behind = [];
  await says("live");
  assert.deepEqual([heard.at(-1)?.sector, heard.at(-1)?.state, row()?.live?.at], [4, "end", "live"]);
  assert.deepEqual(at.landed, ["c1"]);
});

test("the row's truth alone does not end it either while the deploy's watch still hears the old build", async () => {
  const { at, convert, heard, turn, says, row } = await onGitHub();
  await convert();
  at.behind = [];
  await turn();
  assert.deepEqual([row()?.live?.at, heard.at(-1)?.state], ["live", "start"]);
  await says("live");
  assert.equal(heard.at(-1)?.state, "end");
});

test("a commit on top of this one: another build is up, and the lap ends once that build holds the rule", async () => {
  const { at, convert, heard, says } = await onGitHub();
  await convert();
  await says("moved");
  assert.equal(heard.at(-1)?.state, "start", "it is an earlier commit's build, and does not hold it");
  at.behind = [];
  await says("moved");
  assert.deepEqual([heard.at(-1)?.state, at.landed], ["end", ["c1"]]);
});

test("where the server cannot say what its build holds, the deploy's watch is all there is, and late is late", async () => {
  const good = await onGitHub({ known: false });
  await good.convert();
  await good.says("moved");
  assert.equal(good.heard.at(-1)?.state, "start");
  await good.says("live");
  assert.equal(good.heard.at(-1)?.state, "end");
  const late = await onGitHub({ known: false });
  await late.convert();
  await late.says("slow");
  assert.deepEqual(told(late.heard).at(-1), ["4 stopped", "Not live yet. Look on Vercel."]);
});

test("a deploy that does not come stops the lap when the row says it is late, and not before", async (t) => {
  const { convert, heard, says, turn, row } = await onGitHub();
  await convert();
  await says("slow");
  assert.equal(heard.at(-1)?.state, "start");
  const now = Date.now();
  t.mock.method(Date, "now", () => now + SLOW_MS + 60_000);
  await turn();
  assert.equal(row()?.live?.at, "slow");
  assert.deepEqual(told(heard).at(-1), ["4 stopped", "Not live yet. Look on Vercel."]);
});

test("a refusal or an error stops the sector it came in, in the words the press gives", async () => {
  for (const [e, why] of [[new Refused("GitHub said no."), "GitHub said no. Nothing changed."], [new Error("GitHub could not do that"), "It could not be written: GitHub could not do that. Look in Rules before you press Convert again."]] as const) {
    const { at, convert, heard } = await onGitHub();
    at.refuses = e;
    assert.deepEqual(await convert(), { outcome: "refused", why });
    assert.deepEqual(told(heard), [["1 start"], ["1 end"], ["2 start"], ["2 stopped", why]]);
  }
  const { at, convert, heard } = await onGitHub();
  at.fails = new Error("GitHub answered 502");
  const got = await convert();
  assert.deepEqual(told(heard), [["1 start"], ["1 stopped", "GitHub could not be read just now. Nothing changed. Press Convert again."]]);
  assert.equal(got.outcome, "refused");
});

test("saved, and not read back: it says the yes is saved and where, never that nothing changed, and is done", async () => {
  const { at, convert, heard } = await onGitHub();
  // The read before the write works, and the one after it does not.
  let reads = 0;
  Object.defineProperty(at, "fails", { get: () => (++reads > 1 ? new Error("GitHub answered 502") : null) });
  assert.deepEqual(await convert(), { outcome: "done", says: SAVED });
  const [last] = told(heard).slice(-1);
  assert.equal(last?.[0], "3 stopped");
  assert.equal(last?.[1], `${SAVED} Your rules could not be read back just now, so it may not show here yet. There is nothing to press again.`);
});

test("by pull request the fourth sector is held with its link, and the lap goes once it is merged, or closed", async () => {
  for (const merged of [true, false]) {
    const { at, door, convert, heard, accept } = await onGitHub({ via: "pr" });
    await convert();
    assert.deepEqual(told(heard), [...THROUGH, ["4 held", URL_]]);
    await door.refresh();
    assert.equal(heard.at(-1)?.state, "held");
    at.pulls = [];
    if (merged) accept();
    await door.refresh();
    assert.deepEqual(told(heard).at(-1), ["4 over"]);
  }
});

test("a pull request GitHub never listed is held until the branch holds the rule", async () => {
  const { at, door, convert, heard, accept } = await onGitHub({ via: "pr" });
  Object.defineProperty(at, "pulls", { get: () => [], set: () => {} });
  await convert();
  await door.refresh();
  assert.equal(heard.at(-1)?.state, "held");
  accept();
  await door.refresh();
  assert.equal(heard.at(-1)?.state, "over");
});

test("another press on the rule lets its lap go, since the row then says that one", async () => {
  const { convert, heard, door } = await onGitHub();
  await convert();
  await door.change("rule:stale", "off", false);
  await new Promise((r) => setTimeout(r, 520));
  assert.equal((await door.change("rule:stale", "off", true)).outcome, "done");
  assert.deepEqual(told(heard).at(-1), ["4 over"]);
});

test("over a rule already there it asks in the first sector, and a press refused at once has no lap", async () => {
  const { door } = await onGitHub();
  const heard: LapEvent[] = [];
  assert.equal((await door.convert(door.start({ ...rule, id: "type" }, labels), (e) => heard.push(e))).outcome, "asks");
  assert.deepEqual(told(heard), [["1 start"], ["1 end"]]);
  assert.equal((await door.convert(door.start({ ...rule, question: "" }, labels), () => assert.fail("no lap"))).outcome, "refused");
});

test("a folder has three sectors, and so has the lab", async () => {
  const { dir } = madeUpFolder({ "rules/type/rule.json": TYPE, "sheets/data/answers.json": JSON.stringify({ kind: "lines-answers", about: "", answers: [] }) });
  const folder = rulesDoor({ built: await readRuleset({}, null, "nate"), me: NATE, owner: "nate", store: storeOf(), folder: { can: true, kept: async () => null, open: async () => true, ask: async () => true, pick: async () => dir, keep: async () => {} }, placeOf: (d) => placeOf(d, () => assert.fail("not his own")), drafter: "Nate, by hand" });
  const lab = labDoor({ read: [], signed: [], fileLines: [], store: storeOf(), me: NATE, owner: "nate", drafter: "Nate, by hand" });
  for (const door of [folder, lab]) {
    const heard: LapEvent[] = [];
    assert.equal((await door.convert(door.start(rule, labels), (e) => heard.push(e))).outcome, "done");
    assert.deepEqual([door.lap?.sectors, told(heard)], [3, THROUGH]);
  }
});
