import assert from "node:assert/strict";
import { test } from "node:test";

import {
  loadLines,
  MIN_CASES,
  parseLinesFile,
  questionFingerprint,
  rightRateLowerBound,
  type Job,
  type Line,
} from "../src/index.ts";

const job: Job = {
  id: "type",
  instructions: "Pick the one label.",
  options: { bug: "Broken.", docs: "Docs." },
  undo: true,
  outsideEffect: false,
  floor: "ask",
};

function line(overrides: Partial<Line> = {}, evidence: Partial<Line["evidence"]> = {}): Line {
  return {
    job: "type",
    model: "typesafe-ai/jev-1.14.0",
    file: 0.9,
    call: 0.6,
    zeroDataRetention: true,
    signedBy: "nkaustin83",
    signedAt: "2026-12-09T00:00:00.000Z",
    ...overrides,
    evidence: {
      model: "typesafe-ai/jev-1.14.0",
      questionFingerprint: questionFingerprint(job),
      cases: 745,
      rightRate: 0.93,
      aboveCall: { cases: 400, right: 380 },
      aboveFile: { cases: MIN_CASES.file, right: 96 },
      askedWith: [],
      report: "reports/calibration.html",
      measuredAt: "2026-12-09T00:00:00.000Z",
      ...evidence,
    },
  };
}
/** A lines file in the frozen shape, which says rule where the lane says job. */
const file = (...lines: unknown[]) => ({
  version: 1,
  lines: lines.map((l) => {
    if (typeof l !== "object" || l === null || !("job" in l)) return l;
    const { job: rule, ...rest } = l as Line;
    return { rule, ...rest };
  }),
});

test("a signed line with evidence opens", () => {
  const loaded = loadLines(file(line()), [job]);
  assert.equal(loaded.open.get("type")?.file, 0.9);
  assert.deepEqual(loaded.closed, []);
});

test("a line with no signature fails the schema", () => {
  const { signedBy: _s, ...unsigned } = line();
  assert.throws(() => parseLinesFile(file(unsigned)));
  assert.throws(() => parseLinesFile(file({ ...line(), signedBy: "" })));
});

test("a line with no evidence fails the schema", () => {
  const { evidence: _e, ...bare } = line();
  assert.throws(() => parseLinesFile(file(bare)));
});

test("a file line below the call line fails the schema", () => {
  assert.throws(() => parseLinesFile(file(line({ file: 0.5, call: 0.6 }))));
});

test("zero retention off needs a signed exemption", () => {
  assert.throws(() => parseLinesFile(file(line({ zeroDataRetention: false }))));
  assert.doesNotThrow(() => parseLinesFile(file(line({ zeroDataRetention: false, exemptionSignedBy: "nkaustin83" }))));
});

test("a broken file closes every line, and never throws", () => {
  const loaded = loadLines({ version: 2 }, [job]);
  assert.equal(loaded.open.size, 0);
  assert.deepEqual(loaded.closed, [{ job: "type", reason: "schema" }]);
});

test("the pinned id and the id in the evidence must match", () => {
  const loaded = loadLines(file(line({}, { model: "typesafe-ai/jev-1.13.0" })), [job]);
  assert.equal(loaded.open.size, 0);
  assert.equal(loaded.closed[0]?.reason, "evidence-model-mismatch");
});

test("a changed question closes the line", () => {
  const edited: Job = { ...job, options: { ...job.options, docs: "The docs are wrong." } };
  const loaded = loadLines(file(line()), [edited]);
  assert.equal(loaded.closed[0]?.reason, "question-changed");
});

test("cases are counted above the line, not across the job", () => {
  const few = { cases: MIN_CASES.call - 1, right: MIN_CASES.call - 1 };
  assert.equal(loadLines(file(line({}, { cases: 745, aboveCall: few })), [job]).closed[0]?.reason, "too-few-cases");
  const thin = { cases: 40, right: 39 };
  const partial = loadLines(file(line({}, { cases: 745, aboveFile: thin })), [job]);
  assert.equal(partial.open.get("type")?.file, null);
  assert.equal(partial.closed[0]?.reason, "too-few-cases-for-file-line");
});

test("a file line and its above-line cases come together", () => {
  assert.throws(() => parseLinesFile(file(line({ file: null }))));
  assert.throws(() => parseLinesFile(file(line({}, { aboveFile: null }))));
  assert.doesNotThrow(() => parseLinesFile(file(line({ file: null }, { aboveFile: null }))));
});

test("signatures are GitHub handles", () => {
  assert.throws(() => parseLinesFile(file(line({ signedBy: "Nate Austin" }))));
  assert.throws(() => parseLinesFile(file(line({ signedBy: "-nate" }))));
});

test("95 right of 100 could really be 89 percent", () => {
  const low = rightRateLowerBound(95, 100);
  assert.ok(low > 0.88 && low < 0.9, String(low));
  assert.equal(rightRateLowerBound(0, 0), 0);
});

test("a line for an unknown job, or a second line for one job, does not open", () => {
  assert.equal(loadLines(file(line({ job: "area" })), [job]).closed[0]?.reason, "unknown-job");
  const twice = loadLines(file(line(), line()), [job]);
  assert.equal(twice.open.size, 0);
  assert.equal(twice.closed[0]?.reason, "duplicate");
});

test("the fingerprint ignores option order but not wording", () => {
  const reordered: Job = { ...job, options: { docs: "Docs.", bug: "Broken." } };
  assert.equal(questionFingerprint(reordered), questionFingerprint(job));
  assert.notEqual(questionFingerprint({ ...job, instructions: "Pick one." }), questionFingerprint(job));
});

test("a line opens only when its rule is asked the way it was measured", () => {
  const alone = line();
  const together = line({}, { askedWith: ["priority", "area"] });
  assert.equal(loadLines(file(alone), [job]).open.size, 1, "measured alone, asked alone");
  assert.deepEqual(loadLines(file(together), [job]).closed, [{ job: "type", reason: "asked-differently" }], "measured together, asked alone");
  assert.deepEqual(
    loadLines(file(alone), [job], { askedWith: { type: ["priority"] } }).closed,
    [{ job: "type", reason: "asked-differently" }],
    "measured alone, asked together",
  );
  assert.equal(loadLines(file(together), [job], { askedWith: { type: ["area", "priority"] } }).open.size, 1, "the same rules, in any order");
  assert.deepEqual(
    loadLines(file(together), [job], { askedWith: { type: ["priority"] } }).closed,
    [{ job: "type", reason: "asked-differently" }],
    "asked with only some of them",
  );
});

test("evidence must say how the rule was asked, and name no rule twice", () => {
  const { askedWith: _, ...withoutWay } = line().evidence;
  assert.throws(() => parseLinesFile(file({ ...line(), evidence: withoutWay as Line["evidence"] })));
  assert.throws(() => parseLinesFile(file(line({}, { askedWith: ["area", "area"] }))), /named twice/);
});

test("a lines file marked made-up is never loaded: every rule keeps its floor", () => {
  const real = file(line());
  assert.equal(loadLines(real, [job]).open.size, 1, "the same lines open in a file not marked made-up");
  const madeUp = { ...real, madeUp: true };
  assert.doesNotThrow(() => parseLinesFile(madeUp), "a made-up file is in the shape");
  const loaded = loadLines(madeUp, [job]);
  assert.equal(loaded.open.size, 0);
  assert.deepEqual(loaded.closed, [{ job: "type", reason: "made-up" }]);
});

test("the file says rule, never job: a line that names a job is out of the shape", () => {
  assert.throws(() => parseLinesFile({ version: 1, lines: [line()] }));
  assert.equal(parseLinesFile(file(line()))[0]?.job, "type");
});

test("a line someone else signed never opens when the owner is named, nor any line in a copy no one owns", () => {
  const one = file(line());
  assert.equal(loadLines(one, [job]).open.size, 1, "with no owner named, as before");
  assert.equal(loadLines(one, [job], { signedBy: "nkaustin83" }).open.size, 1);
  assert.equal(loadLines(one, [job], { signedBy: "NKAustin83" }).open.size, 1, "GitHub reads big and small letters as one");
  assert.deepEqual(loadLines(one, [job], { signedBy: "someone-else" }).closed, [{ job: "type", reason: "not-the-owners" }]);
  assert.deepEqual(loadLines(one, [job], { signedBy: null }).closed, [{ job: "type", reason: "not-the-owners" }]);
});

// Planning's call, Dec 17, break 7: an owner known by a handle and a Lines account, or by the account alone, as one who
// claimed Lines by email is. Made-up account.
test("a line the owner signed in any of their forms opens, and one by anyone else never does", () => {
  const ACCOUNT = "lines:abc123 Made Up Owner";
  const byAccount = file(line({ signedBy: ACCOUNT }));
  const opens = (input: unknown, signedBy: string | readonly string[] | null) => loadLines(input, [job], { signedBy }).open.size;
  assert.equal(opens(byAccount, ["nkaustin83", ACCOUNT]), 1, "signed by their account, known by both");
  assert.equal(opens(file(line()), ["nkaustin83", ACCOUNT]), 1, "signed by their handle, known by both");
  assert.equal(opens(byAccount, [ACCOUNT]), 1, "an owner by email alone");
  assert.equal(opens(byAccount, ACCOUNT), 1, "one form, as a string");
  assert.equal(opens(file(line({ signedBy: "lines:abc123 Another Name" })), [ACCOUNT]), 1, "an account is known by its id");
  assert.equal(opens(file(line({ signedBy: "lines:zzz999 Someone Else" })), ["nkaustin83", ACCOUNT]), 0);
  assert.equal(opens(byAccount, ["nkaustin83"]), 0, "an account the owner file does not name");
  assert.equal(opens(byAccount, []), 0, "no form: a copy no one owns");
});

test("planted: the old match, one string by its letters, refuses the owner's line signed by their account", () => {
  const ACCOUNT = "lines:abc123 Made Up Owner";
  const old = (signedBy: string, owner: string) => signedBy.toLowerCase() === owner.toLowerCase();
  // brief.ts wrote the owner handle first, so an owner known by both was asked as their handle alone.
  assert.equal(old(ACCOUNT, "nkaustin83"), false);
  assert.equal(loadLines(file(line({ signedBy: ACCOUNT })), [job], { signedBy: "nkaustin83" }).open.size, 0);
  assert.equal(loadLines(file(line({ signedBy: ACCOUNT })), [job], { signedBy: ["nkaustin83", ACCOUNT] }).open.size, 1);
});
