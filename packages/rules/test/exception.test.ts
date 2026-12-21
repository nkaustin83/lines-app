// The owner's exception to zero retention: its own record, made only by the owner's typed press, read by a race. Made-up
// rules and made-up people only.
import assert from "node:assert/strict";
import { test } from "node:test";

import { parseExceptions } from "@eve-lines/shapes";

import { exceptionsOf, giveException, giveYes, readRuleset, type Result } from "../src/index.ts";
import { withChange } from "../src/files.ts";
import { accepted, AT, files, json, lineOf, OWNER, ruleOf } from "./made-up.ts";

const KEEPER = "made-up/keeper";
const ACCOUNT = "lines:Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu Made Up Owner";
const ask = (more: object = {}) => ({ rule: "size", model: KEEPER, keeps: true, ...more });
const by = (more: object = {}) => ({ by: OWNER, at: AT, typed: "size", ...more });
const refused = (r: Result, why: RegExp) => {
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.why, why);
};

test("the owner's typed press keeps an exception in the rule's own record, and a race reads it", async () => {
  const at = files({ size: accepted("size") });
  assert.deepEqual(exceptionsOf(await readRuleset(at), at, "size"), {});
  const r = await giveException(at, ask(), by({ typed: " Size " }));
  assert.ok(r.ok, r.ok ? "" : r.why);
  if (!r.ok) return;
  assert.deepEqual(Object.keys(r.files), ["rules/size/exceptions.json"], "its own record, never a line, and no yes");
  const next = withChange(at, r.files);
  const kept = parseExceptions(JSON.parse(next["rules/size/exceptions.json"] as string));
  assert.deepEqual(kept.exceptions, [{ model: KEEPER, by: OWNER, at: AT }]);
  assert.match(kept.about, /never on private ones/);
  assert.deepEqual(exceptionsOf(await readRuleset(next), next, "size"), { [KEEPER]: OWNER });
  assert.deepEqual(exceptionsOf(await readRuleset(next), next, "other"), {}, "one rule's exception is never another's");
  refused(await giveException(next, ask(), by()), /has an exception for made-up\/keeper already/);
});

test("refused: no owner, someone else, no name typed, a model that keeps nothing, a made-up rule, no such rule", async () => {
  const at = files({ size: accepted("size"), example: ruleOf("example", { madeUp: true }) });
  refused(await giveException(files({ size: accepted("size") }, { "config/owner.json": json({ github: null }) }), ask(), by()), /No one owns this copy/);
  refused(await giveException(at, ask(), by({ by: "someone-else" })), /Only made-up-owner makes an exception here/);
  for (const typed of ["", "yes", "siz"]) refused(await giveException(at, ask(), by({ typed })), /type the rule's name, size/);
  refused(await giveException(at, ask({ keeps: false }), by()), /keeps nothing it is sent, so it needs no exception/);
  refused(await giveException(at, ask({ rule: "example" }), by({ typed: "example" })), /made-up example/);
  refused(await giveException(at, ask({ rule: "nope" }), by({ typed: "nope" })), /There is no rule nope/);
  refused(await giveException(at, ask(), by({ at: "not a time" })), /no time/);
});

test("planted: an exception written by hand, by someone else, carries nothing", async () => {
  const forged = json({ kind: "lines-exceptions", version: 1, rule: "size", about: "Made up.", exceptions: [{ model: KEEPER, by: "someone-else", at: AT }] });
  const at = files({ size: accepted("size") }, { "rules/size/exceptions.json": forged });
  assert.deepEqual(exceptionsOf(await readRuleset(at), at, "size"), {});
  const broken = files({ size: accepted("size") }, { "rules/size/exceptions.json": "{ not json" });
  assert.deepEqual(exceptionsOf(await readRuleset(broken), broken, "size"), {});
});

test("either of the owner's forms makes it, and a line signed later carries it", async () => {
  const both = { "config/owner.json": json({ github: OWNER, lines: ACCOUNT }) };
  const at = files({ size: accepted("size") }, both);
  const r = await giveException(at, ask(), by({ by: ACCOUNT }));
  assert.ok(r.ok, r.ok ? "" : r.why);
  if (!r.ok) return;
  const next = withChange(at, r.files);
  const [exempt] = Object.values(exceptionsOf(await readRuleset(next), next, "size"));
  assert.equal(exempt, ACCOUNT);
  // The race carries it into the line it proposes, as exemptionSignedBy. The owner signs it by GitHub, and it counts.
  const line = await lineOf(accepted("size"), { model: KEEPER, zeroDataRetention: false, exemptionSignedBy: exempt }, { model: KEEPER });
  const signed = await giveYes(next, { kind: "sign", rule: "size", line }, { by: OWNER, at: AT, typed: "size" });
  assert.ok(signed.ok, signed.ok ? "" : signed.why);
  const forged = await giveYes(next, { kind: "sign", rule: "size", line: { ...line, exemptionSignedBy: "someone-else" } }, { by: OWNER, at: AT, typed: "size" });
  refused(forged, /keeps what it is sent\. It runs only by an exception the owner makes: lines except size --model made-up\/keeper/);
});

test("from the web, an exception needs the server's word that it proved the owner, as a yes does; on the owner's own machine it needs none", async () => {
  const at = files({ size: accepted("size") });
  for (const how of [{ via: "hosted" }, { via: "hosted", proved: false }]) refused(await giveException(at, ask(), by(how)), /counts only where Lines matched the owner by their GitHub number/);
  assert.ok((await giveException(at, ask(), by({ via: "hosted", proved: true }))).ok);
  assert.ok((await giveException(at, ask(), by())).ok);
});
