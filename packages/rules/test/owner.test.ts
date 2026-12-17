// The one change to who owns a copy, made the same way by lines init and the setup page. Phase D, D4.
import assert from "node:assert/strict";
import { test } from "node:test";

import { parseOwner } from "@eve-lines/shapes";

import { GENERATED, ownerChange, readRuleset } from "../src/index.ts";
import { accepted, files, json } from "./made-up.ts";

const ACCOUNT = "lines:Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu Dana Reyes";
const NONE = { "config/owner.json": json({ github: null }) };

test("a copy with no owner: owner.json names them as lines init writes it, and the message says who", async () => {
  const r = await ownerChange(files({}, NONE), { github: "ana" });
  assert.ok(r.ok);
  assert.equal(r.files["config/owner.json"], `${JSON.stringify({ about: "The one person whose yes counts here, by GitHub handle.", github: "ana" }, null, 2)}\n`);
  assert.equal(r.message, "ana owns this copy");
  assert.equal(typeof r.files[GENERATED], "string", "the Brief's list is written when the repo holds it");
});

test("a Lines account owns a copy with no GitHub, in C7's form", async () => {
  const r = await ownerChange(files({}, NONE), { github: null, lines: ACCOUNT });
  assert.ok(r.ok);
  const owner = parseOwner(JSON.parse(r.files["config/owner.json"] as string));
  assert.deepEqual([owner.github, owner.lines], [null, ACCOUNT]);
  assert.equal(r.message, `${ACCOUNT} owns this copy`);
  assert.equal((await readRuleset({ ...files({}, NONE), ...r.files })).owner, ACCOUNT);
});

test("the same owner, in either form, writes nothing; a new form for them is written", async () => {
  const both = files({}, { "config/owner.json": json({ github: "ana", lines: ACCOUNT }) });
  assert.deepEqual(await ownerChange(both, { github: "ANA", lines: "lines:Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu Dana R." }), { ok: false, why: "ana owns this copy already.", same: true });
  const githubOnly = files({}, { "config/owner.json": json({ github: "ana" }) });
  assert.equal((await ownerChange(githubOnly, { github: "ana" })).ok, false);
  const added = await ownerChange(githubOnly, { github: "ana", lines: ACCOUNT });
  assert.ok(added.ok, "the same person, with their Lines account added");
});

test("planted: someone else is refused, naming who owns it, unless lines init's typed confirm gives replace", async () => {
  const theirs = files({ size: accepted("size") }, { "config/owner.json": json({ github: "made-up-owner" }) });
  const r = await ownerChange(theirs, { github: null, lines: ACCOUNT });
  assert.equal(r.ok, false);
  assert.match(r.ok ? "" : r.why, /made-up-owner's/);
  assert.equal("same" in r, false);
  const given = await ownerChange(theirs, { github: "ana" }, { replace: true });
  assert.ok(given.ok);
  const after = await readRuleset({ ...theirs, ...given.files });
  assert.equal(after.rules[0]?.acceptedBySomeoneElse, "made-up-owner", "their rules read as drafts, with no file of their own");
});

test("planted: no owner, a bad handle, and an email address are refused, and nothing is written", async () => {
  const at = files({}, NONE);
  for (const bad of [{ github: null }, { github: "not a handle" }, { github: "ana@example.com" }, { github: null, lines: "lines:abc dana@example.com" }]) {
    const r = await ownerChange(at, bad);
    assert.equal(r.ok, false, JSON.stringify(bad));
    assert.equal("files" in r, false);
  }
});
