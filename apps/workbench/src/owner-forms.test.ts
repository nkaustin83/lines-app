// An owner who claimed Lines by email accepts, converts, and signs on the hosted page: C12 break 7, Dec 17. Their
// config/owner.json is { github: null, lines: "lines:<id> <name>" }, as packages/rules/src/owner.ts writes it from the setup page,
// and the page read config.github alone, so Convert said "Nobody can accept yet". Here the page's own reader and its gate
// take what packages/rules writes for such an owner.
import assert from "node:assert/strict";
import { test } from "node:test";

import { convert, giveYes } from "@eve-lines/rules";
import { parseRule } from "@eve-lines/shapes";

import { files, json, labelsOf, lineOf, ruleOf } from "../../../packages/rules/test/made-up.ts";
import { ownerFormsOf, pageOwner } from "./owner-forms.ts";
import { readRuleset, rulesOf } from "./ruleset/read.ts";
import { mayAccept } from "./seam/only-owner.ts";

const ACCOUNT = "lines:Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu C12 Owner";
/** How the server writes them now, by signerOf: the same id, their name as it reads today. */
const SIGNED_IN = "lines:Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu C12 owner";
const EMAIL_OWNER = { github: null, lines: ACCOUNT };
const AT = "2026-12-17T09:00:00-06:00";
const LATER = "2026-12-17T09:05:00-06:00";
const person = (id: string) => ({ kind: "person", id });
/** What a yes changes, laid over the files, as packages/rules' withChange does. */
const withChange = (at: Record<string, string>, change: Record<string, string | null>) => Object.fromEntries(Object.entries({ ...at, ...change }).filter((e): e is [string, string] => e[1] !== null));

test("the page's owner: an email owner by their Lines account, a GitHub owner by their handle, and one the server says owns it", () => {
  const email = pageOwner({ owners: ownerFormsOf(EMAIL_OWNER), handle: SIGNED_IN, role: "owner" });
  assert.deepEqual([email.owner, email.me], [ACCOUNT, ACCOUNT]);
  assert.deepEqual(mayAccept(person(email.me), email.owner), { ok: true });
  // Renamed since, or written in other letters: one person by the id.
  assert.equal(pageOwner({ owners: [ACCOUNT], handle: "lines:Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu Someone Else", role: "owner" }).me, ACCOUNT);
  const gh = pageOwner({ owners: ownerFormsOf({ github: "Dana-GH" }), handle: "dana-gh", role: "owner" });
  assert.deepEqual([gh.owner, gh.me, mayAccept(person(gh.me), gh.owner).ok], ["Dana-GH", "Dana-GH", true]);
  // Before the redeploy carries owner.json: the copy's own says no one, and the server says this person owns it.
  const early = pageOwner({ owners: ownerFormsOf({ github: null }), handle: SIGNED_IN, role: "owner" });
  assert.equal(mayAccept(person(early.me), early.owner).ok, true);
  // Known by both forms, signed in by either.
  const both = ownerFormsOf({ github: "dana-gh", lines: ACCOUNT });
  assert.equal(pageOwner({ owners: both, handle: SIGNED_IN, role: "owner" }).owner, ACCOUNT);
  assert.equal(pageOwner({ owners: both, handle: "Dana-GH", role: "owner" }).owner, "dana-gh");
  // Anyone else acts as themself, and cannot accept: another account, a member, and one with the id's letters as a handle.
  for (const [handle, role] of [["lines:other1 C12 Owner", "member"], ["someone", "admin"], ["Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu", "member"]] as const) {
    const p = pageOwner({ owners: ownerFormsOf(EMAIL_OWNER), handle, role });
    assert.equal(p.me, handle);
    assert.equal(mayAccept(person(p.me), p.owner).ok, false, handle);
  }
  // Planted: the page's old read, config.github alone, refuses the email owner, as copy 2 did.
  assert.deepEqual(mayAccept(person(SIGNED_IN), EMAIL_OWNER.github ?? undefined), { ok: false, why: "Nobody can accept yet: Lines has no owner set. Nothing changed." });
});

test("an email owner's Convert, yes, and signed lines read as theirs on the page, written in their Lines form", async () => {
  let at = files({}, { "config/owner.json": json(EMAIL_OWNER) });
  const { forms } = pageOwner({ owners: ownerFormsOf(EMAIL_OWNER), handle: SIGNED_IN, role: "owner" });
  // Convert: one press saves the draft and accepts it, as the hosted page's press does.
  const made = await convert(at, { rule: ruleOf("size"), labels: labelsOf() }, { by: SIGNED_IN, at: AT, via: "hosted" });
  assert.ok(made.ok, made.ok ? "" : made.why);
  at = withChange(at, made.files);
  const rule = parseRule(JSON.parse(at["rules/size/rule.json"] as string));
  assert.equal(rule.acceptedBy, ACCOUNT);
  assert.equal(rulesOf(await readRuleset(at, null, forms), forms[0]!).find((i) => i.rule.id === "size")?.state, "accepted");
  // Signing its lines, by the hosted yes.
  const signed = await giveYes(at, { kind: "sign", rule: "size", line: await lineOf(rule) }, { by: SIGNED_IN, at: LATER, typed: "size", via: "hosted" });
  assert.ok(signed.ok, signed.ok ? "" : signed.why);
  at = withChange(at, signed.files);
  const read = await readRuleset(at, null, forms);
  assert.deepEqual(read.signed, ["size"]);
  assert.equal(rulesOf(read, forms[0]!).find((i) => i.rule.id === "size")?.state, "signed");
  // Planted: read as the old page read it, by config.github alone, the owner's own yes and lines are no one's.
  const old = await readRuleset(at, null, EMAIL_OWNER.github ?? "");
  assert.deepEqual(old.signed, []);
  assert.notEqual(rulesOf(old, "").find((i) => i.rule.id === "size")?.state, "signed");
});
