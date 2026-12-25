// Accepting a rule, signing its lines, and answering the Brief are the owner's alone. So a sentence about one of these says "you" to the owner,
// and names the owner to anyone else, by the one question in may.ts. browser/who-may.spec.ts reads what an admin and a member then see.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { parseRule } from "@eve-lines/shapes";

import { TOLD_AS_THEIRS } from "../../test/owner-acts.ts";
import { aboutLines } from "./about-lines.ts";
import { closedWords } from "./closed.ts";
import { convertedElsewhere, keptElsewhere } from "./elsewhere.ts";
import { insightsOf } from "./insight.ts";
import { liveWords } from "./live.ts";
import { mayOf, type Standing } from "./may.ts";
import { neverSure } from "./race.ts";
import { type Labels, noLabels, type RulesetItem } from "./ruleset.ts";
import { STILL_DRAFT } from "./sign-at.ts";
import { lineInWords, oneSided, unsignedSide } from "./types.ts";
import { raceOutputs } from "../seam/runs.ts";
import { trailOf } from "../seam/trail.ts";

const RULE = parseRule({ ...JSON.parse(readFileSync(new URL("../../../../packages/shapes/examples/rule.flag.made-up.json", import.meta.url), "utf8")), madeUp: undefined, id: "is-large" });
const HERE: Labels = { ...noLabels(), project: "shop", workflow: "orders" };
const BRIEF = { project: "shop", workflow: "orders" } as never;
const item = (over: Partial<RulesetItem> = {}) => ({ key: "rule:is-large", rule: RULE, labels: HERE, state: "accepted", uncommitted: false, off: false, converted: true, noDelete: false, waiting: false, madeUp: false, needs: null, ...over }) as RulesetItem;
const SURE = { call: 0.7, file: 0.9 };
const at = { kept: "dana/rules", own: "dana/lines" };

/** Every sentence that names what only the owner may do, as this person reads it. */
const readBy = (standing: Standing) => {
  const may = mayOf({ standing, can: { where: true, race: true } });
  const mine = may("sign");
  const floor = (f: "ask" | "skip") => ({ ...RULE, floor: f }) as typeof RULE;
  return {
    sort: lineInWords(SURE, { mine }),
    decides: lineInWords({ call: 0.7, file: null }, { mine }),
    yes: lineInWords({ ...SURE, answer: "yes" }, { mine }),
    no: lineInWords({ call: 0.7, file: null, answer: "no" }, { mine }),
    side: unsignedSide("no", { mine }),
    one: oneSided([{ ...SURE, answer: "yes" }], { mine }),
    never: neverSure(["p0"], null, { mine, asked: false }),
    shut: closedWords([{ why: "question-changed" }], may)[0],
    none: aboutLines(item(), may, { brief: BRIEF })[0]?.says,
    runs: insightsOf(floor("ask"), HERE, BRIEF, mine).find((i) => i.id === "runs")?.says,
    quiet: insightsOf(floor("skip"), HERE, BRIEF, mine).find((i) => i.id === "quiet")?.says,
    asked: insightsOf(RULE, { ...HERE, runs: "asked" }, BRIEF, mine).find((i) => i.id === "asked")?.says,
    kept: keptElsewhere(at, mine),
    there: convertedElsewhere(mine),
    live: liveWords({ at: "live", since: 0 }, "is-large", { signed: false, runs: true, asked: true, mine }),
    slow: liveWords({ at: "slow", since: 0 }, "is-large", { signed: true, runs: true, mine }),
    draft: STILL_DRAFT("is-large", mine),
  };
};

test("the owner is told what they may do as theirs, and an admin and a member that the owner does it", () => {
  const [owner, admin, member] = (["owner", "admin", "member"] as const).map(readBy) as [ReturnType<typeof readBy>, ReturnType<typeof readBy>, ReturnType<typeof readBy>];
  for (const [name, says] of Object.entries(owner)) assert.ok(says, `${name} is said`);
  assert.deepEqual(owner, {
    sort: "Below 0.7, it asks you. From 0.7 up, it suggests an answer. From 0.9 up, it files by itself, and you can undo it.",
    decides: owner.decides,
    yes: "On yes: below 0.7, it asks you. From 0.7 up, it suggests yes. From 0.9 up, it files the yes by itself, and you can undo it.",
    no: "On no: below 0.7, it asks you. From 0.7 up, it suggests no. It always asks you about a no.",
    side: "it asks you about every no",
    one: "Only its yes side is signed, so it asks you about every no.",
    never: "p0 only asks you, at any score: it never files it by itself.",
    shut: "Its signed line is not in use: the rule's words changed after it was measured. The signature is kept on record. To put a line to work again, race the rule and sign the lines the race finds.",
    none: "is-large has no signed line, so the Brief asks about every case, and an application cannot ask it. To give it one, race it and sign the lines the race finds.",
    runs: "Once you convert it, the Brief asks you about it on every new GitHub issue, until you sign its lines.",
    quiet: "Once you convert it, it adds nothing to the Brief until you sign its lines.",
    asked: "Once you convert it and sign its lines, your coding agent can ask it. Until then nothing runs it, and it asks you nothing.",
    kept: owner.kept,
    there: "Once you convert it, nothing runs it and no application can ask it, while your rules are kept in another repo.",
    live: "is-large is live. Your coding agent can ask it once you sign its lines.",
    slow: "The running Lines does not have this change yet. Look at its last deploy on Vercel.",
    draft: "is-large is a draft, so it has no lines to sign. Accept it first, then race it.",
  });
  assert.match(owner.decides, /it suggests an answer, and you decide\./);
  assert.match(owner.kept, /\. You can write, race and sign them here,/);
  assert.deepEqual(member, {
    sort: "Below 0.7, it asks the owner. From 0.7 up, it suggests an answer. From 0.9 up, it files by itself, and the owner can undo it.",
    decides: owner.decides.replace("asks you", "asks the owner").replace("you decide", "the owner decides"),
    yes: "On yes: below 0.7, it asks the owner. From 0.7 up, it suggests yes. From 0.9 up, it files the yes by itself, and the owner can undo it.",
    no: "On no: below 0.7, it asks the owner. From 0.7 up, it suggests no. It always asks the owner about a no.",
    side: "it asks the owner about every no",
    one: "Only its yes side is signed, so it asks the owner about every no.",
    never: "p0 only asks the owner, at any score: it never files it by itself.",
    shut: "Its signed line is not in use: the rule's words changed after it was measured. The signature is kept on record. To put a line to work again, the owner races the rule and signs the lines the race finds.",
    none: "is-large has no signed line, so the Brief asks about every case, and an application cannot ask it. To give it one, the owner races it and signs the lines the race finds.",
    runs: "Once the owner converts it, the Brief asks them about it on every new GitHub issue, until they sign its lines.",
    quiet: "Once the owner converts it, it adds nothing to the Brief until they sign its lines.",
    asked: "Once the owner converts it and signs its lines, your coding agent can ask it. Until then nothing runs it, and it asks the owner nothing.",
    kept: owner.kept.replace(". You can write", ". The owner can write"),
    there: "Once the owner converts it, nothing runs it and no application can ask it, while your rules are kept in another repo.",
    live: "is-large is live. Your coding agent can ask it once the owner signs its lines.",
    slow: "The running Lines does not have this change yet. The owner can look at its last deploy on Vercel.",
    draft: "is-large is a draft, so it has no lines to sign. The owner accepts it first, and then it can be raced.",
  });
  // An admin may race, and only the owner may sign what the race finds.
  assert.deepEqual(admin, {
    ...member,
    shut: "Its signed line is not in use: the rule's words changed after it was measured. The signature is kept on record. To put a line to work again, race the rule, and the owner signs the lines the race finds.",
    none: "is-large has no signed line, so the Brief asks about every case, and an application cannot ask it. To give it one, race it, and the owner signs the lines the race finds.",
  });
  for (const says of [...Object.values(admin), ...Object.values(member)]) assert.doesNotMatch(String(says), TOLD_AS_THEIRS);
});

test("Runs and the history say it so too: a race's lines to sign, and how a yes is taken back", () => {
  const model = { id: "made-up/one", asked: 40, failed: 0, right: 39, rightRate: 0.97, lowestRate: 0.9, spentUsd: 0, line: { call: 0.7, file: 0.9 }, why: null };
  const race = { id: "r", rule: "is-large", by: "dana", capUsd: 1, startedAt: "2026-12-20T10:00:00Z", endedAt: "2026-12-20T10:01:00Z", run: { models: [model], spentUsd: 0 } } as never;
  const says = (mine: boolean) => JSON.stringify(raceOutputs(race, mine));
  assert.match(says(true), /To sign them, open is-large's race in Rules and type its name\./);
  assert.match(says(false), /To sign them, the owner opens is-large's race in Rules and types its name\./);
  assert.doesNotMatch(says(false), TOLD_AS_THEIRS);
  const back = (mine: boolean) => trailOf((["accept", "off", "on", "undo"] as const).map((kind, i) => ({ kind, rule: "is-large", by: "dana", at: `2026-12-2${i}T10:00:00-06:00`, words: `sha256:${"a".repeat(64)}` })), mine).map((h) => ("how" in h.takeBack ? h.takeBack.how : null)).toSorted();
  assert.deepEqual(back(true), ["In Rules, convert is-large again.", "In Rules, press Off on is-large.", "In Rules, press On on is-large.", "In Rules, press Undo on is-large: it goes back to a draft."]);
  assert.deepEqual(back(false), ["In Rules, the owner converts is-large again.", "In Rules, the owner presses Off on is-large.", "In Rules, the owner presses On on is-large.", "In Rules, the owner presses Undo on is-large: it goes back to a draft."]);
});

// Sentences that tell a reader an owner's act is theirs, and do not ask who reads them on the same line. Each is shown to the owner alone, and
// this says why. A new one fails this until it asks, or until a person has looked at who reaches it and added it.
const THE_OWNER_ALONE: Record<string, readonly [number, string]> = {
  "hosted/people.tsx": [2, "Settings' People, which admin.tsx gives to the owner alone"],
  "ruleset/change.ts": [6, "what a press asks first, or refuses: one by anyone else is refused before either"],
  "ruleset/convert-lap-view.tsx": [1, "a lap begins with the owner's Convert"],
  "ruleset/folder.ts": [2, "said after the owner's own press"],
  "ruleset/place.ts": [2, "said after the owner's own press"],
  "ruleset/race-report.tsx": [1, "the box that signs, drawn where may(\"sign\") says so"],
  "ruleset/rules-door.ts": [1, "the page on the owner's own computer, which main.tsx gives to the owner alone"],
  "ruleset/ruleset-view.tsx": [1, "the form with no Send to owner, which everyone but the owner has"],
  "seam/needs.ts": [6, "what waits on the owner: feedOf and glanceOf make no such card or figure for anyone else"],
  "seam/runs.ts": [1, "the run of a yes that the owner has just given here"],
  "shell/rail-foot.tsx": [1, "how many people wait, which admin.tsx gives to the owner alone"],
};
/** A sentence's line asks who reads it: `mine`, may("sign") and the like, or the owner by name. */
const ASKS_WHO = /\b(?:mine|owner|ofOwner|may\("\w+"\)) \?/i;
test("no sentence in src tells a reader an owner's act is theirs without asking who reads it", () => {
  const src = new URL("../", import.meta.url);
  const found: Record<string, string[]> = {};
  for (const f of readdirSync(src, { recursive: true, encoding: "utf8" }).map((n) => n.replaceAll("\\", "/")).filter((n) => /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) && !/^(?:lab|setup)\//.test(n))) {
    const code = readFileSync(new URL(f, src), "utf8").replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
    for (const line of code.split("\n").map((l) => l.replace(/(^|\s)\/\/ .*$/, ""))) if (TOLD_AS_THEIRS.test(line) && !ASKS_WHO.test(line)) (found[f] ??= []).push(line.trim().slice(0, 200));
  }
  assert.deepEqual(Object.entries(found).filter(([f, all]) => all.length !== THE_OWNER_ALONE[f]?.[0]).flatMap(([f, all]) => all.map((l) => `${f}: ${l}`)), []);
  assert.deepEqual(Object.keys(THE_OWNER_ALONE).filter((f) => !found[f]), [], "one that is no longer there");
});
