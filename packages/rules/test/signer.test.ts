// An owner known by a Lines account, with or without a GitHub handle: the order of Dec 16, C7.
import assert from "node:assert/strict";
import { test } from "node:test";

import { parseLines, parseRule, parseYeses, wordsFingerprint } from "@eve-lines/shapes";

import { giveYes, isOwner, ownersFormOf, readRuleset } from "../src/index.ts";
import { withChange } from "../src/files.ts";
import { AT, files, json, lineOf, ruleOf } from "./made-up.ts";

const ACCOUNT = "lines:Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu Dana Reyes";
const RENAMED = "lines:Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu Dana R.";
const LATER = "2026-12-10T13:00:00-08:00";

test("an owner with no GitHub accepts and signs by their Lines account, in the form owner.json writes", async () => {
  let at = files({ size: ruleOf("size") }, { "config/owner.json": json({ github: null, lines: ACCOUNT }) });
  const set = await readRuleset(at);
  assert.deepEqual([set.owner, set.ownerSigners], [ACCOUNT, [ACCOUNT]]);

  const w = await wordsFingerprint(parseRule(ruleOf("size")));
  const accept = await giveYes(at, { kind: "accept", rule: "size", words: w }, { by: RENAMED, at: AT });
  assert.ok(accept.ok, accept.ok ? "" : accept.why);
  at = withChange(at, accept.files);
  const rule = parseRule(JSON.parse(at["rules/size/rule.json"] as string));
  assert.equal(rule.acceptedBy, ACCOUNT, "the owner's own form is written, whatever name the yes came with");
  assert.equal((await readRuleset(at)).rules[0]?.state, "accepted");

  const sign = await giveYes(at, { kind: "sign", rule: "size", line: await lineOf(rule) }, { by: ACCOUNT, at: LATER, typed: "size" });
  assert.ok(sign.ok, sign.ok ? "" : sign.why);
  at = withChange(at, sign.files);
  assert.equal(parseLines(JSON.parse(at["rules/size/lines.json"] as string)).lines[0]?.signedBy, ACCOUNT);
  assert.equal((await readRuleset(at)).rules[0]?.state, "signed");
  assert.deepEqual(parseYeses(JSON.parse(at["rules/yeses.json"] as string)).yeses.map((y) => y.by), [ACCOUNT, ACCOUNT]);
});

test("planted: another account, or a handle with the same letters as the id, gives no yes", async () => {
  const at = files({ size: ruleOf("size") }, { "config/owner.json": json({ github: null, lines: ACCOUNT }) });
  const w = await wordsFingerprint(parseRule(ruleOf("size")));
  for (const by of ["lines:other1 Dana Reyes", "Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu"]) {
    const r = await giveYes(at, { kind: "accept", rule: "size", words: w }, { by, at: AT });
    assert.equal(r.ok, false, by);
  }
});

test("an owner known by both counts by either, and each yes keeps the form it came by", () => {
  const both = ["made-up-owner", ACCOUNT];
  assert.equal(isOwner("Made-Up-Owner", both), true);
  assert.equal(isOwner(RENAMED, both), true);
  assert.equal(isOwner("someone-else", both), false);
  assert.equal(ownersFormOf("MADE-UP-OWNER", both), "made-up-owner");
  assert.equal(ownersFormOf(RENAMED, both), ACCOUNT);
  assert.equal(isOwner("made-up-owner", "made-up-owner"), true, "one form, as before");
  assert.equal(isOwner(null, both), false);
});
