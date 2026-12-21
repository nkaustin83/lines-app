// A signer is a GitHub handle or a Lines account: the order of Dec 16, C7. Every file in git today still reads.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { EMAIL, linesSigner, parseLines, parseOwner, parseRule, parseSigner, parseYeses, sameSigner, signer, signerKey } from "../src/index.ts";

const SAMPLE = "lines:Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu Dana Reyes";
const ok = (s: string) => signer.safeParse(s).success;

test("a GitHub handle reads as before, and a Lines account reads by its prefix, its id, and its name", () => {
  assert.deepEqual(parseSigner("nkaustin83"), { kind: "github", handle: "nkaustin83" });
  assert.deepEqual(parseSigner(SAMPLE), { kind: "lines", id: "Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu", name: "Dana Reyes" });
  assert.equal(ok("nkaustin83"), true);
  assert.equal(ok(SAMPLE), true);
  assert.equal(ok(`lines:abc ${"n".repeat(80)}`), true, "a name of 80 characters");
});

test("planted: what is neither form is refused", () => {
  for (const bad of ["", "lines:abc", "lines:abc ", "lines: Dana", "lines:a-b Dana", "lines:abc  Dana", "lines:abc Dana ", "lines:abc Dana\nReyes", `lines:abc ${"n".repeat(81)}`, "x:y Dana", "nkaustin83 Dana", "-nkaustin83"]) {
    assert.equal(ok(bad), false, JSON.stringify(bad));
    assert.equal(parseSigner(bad), null, JSON.stringify(bad));
  }
});

test("planted: an email address is never a signer, as a handle or as a name", () => {
  for (const bad of ["dana@example.com", "lines:abc dana@example.com", "lines:abc Dana @ Acme"]) assert.equal(ok(bad), false, bad);
  assert.match("by dana@example.com today", EMAIL);
  assert.doesNotMatch(SAMPLE, EMAIL);
});

test("two signers are one by handle, in big or small letters, or by account id, whatever the names say", () => {
  assert.equal(sameSigner("NKaustin83", "nkaustin83"), true);
  assert.equal(sameSigner("lines:abc Dana", "lines:abc Dana Reyes"), true);
  assert.equal(sameSigner("lines:abc Dana", "lines:abd Dana"), false);
  assert.equal(sameSigner("abc", "lines:abc Dana"), false, "a handle is never an account");
  assert.equal(sameSigner(null, "nkaustin83"), false);
  assert.equal(signerKey("lines:abc Dana"), "lines:abc");
});

test("linesSigner writes the form, cleaning the name, and refuses a bad id or an empty name", () => {
  assert.equal(linesSigner("Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu", "Dana Reyes"), SAMPLE);
  assert.equal(linesSigner("abc", "  Dana \t  Reyes\u0007 "), "lines:abc Dana Reyes");
  assert.equal(linesSigner("abc", "n".repeat(90)), `lines:abc ${"n".repeat(80)}`);
  assert.throws(() => linesSigner("a-b", "Dana"), /letters and digits/);
  assert.throws(() => linesSigner("abc", " \t "), /display name/);
});

test("linesSigner writes no part of a name that may be an address: one with an \"@\" in it, typed, small or wide, is \"Lines account\"", () => {
  for (const name of ["dana@example.com", "Dana @ Reyes", "Dana (dana@example.com)", "dana\uFF20example.com", "dana\uFE6Bexample.com", " @ ", `${"n".repeat(90)}@example.com`]) {
    assert.equal(linesSigner("abc", name), "lines:abc Lines account", name);
    assert.equal(ok(linesSigner("abc", name)), true, name);
  }
  // One written before this, with the "@" made a space, is still read, and is still the same person.
  assert.equal(ok("lines:abc dana example.com"), true);
  assert.equal(sameSigner("lines:abc dana example.com", linesSigner("abc", "dana@example.com")), true);
});

test("every field that names a signer takes both forms", () => {
  const at = "2026-12-16T12:00:00-06:00";
  assert.equal(parseOwner({ github: null, lines: SAMPLE }).lines, SAMPLE);
  assert.equal(parseOwner({ github: "nkaustin83" }).github, "nkaustin83", "an owner.json from before still reads");
  assert.throws(() => parseOwner({ github: null, lines: "nkaustin83" }), "lines holds an account, never a handle");
  const yeses = parseYeses({ kind: "lines-yeses", version: 1, yeses: [{ kind: "off", rule: "type", by: SAMPLE, at }] });
  assert.equal(yeses.yeses[0]?.by, SAMPLE);
});

test("every rule, lines, yeses, and owner file in git today still reads", () => {
  const root = fileURLToPath(new URL("../../..", import.meta.url));
  const files = execFileSync("git", ["ls-files", "rules", "config/owner.json"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
  const read = (f: string): unknown => JSON.parse(readFileSync(`${root}/${f}`, "utf8"));
  let n = 0;
  for (const f of files) {
    if (/^rules\/[^/]+\/rule\.json$/.test(f)) parseRule(read(f));
    else if (/^rules\/[^/]+\/lines\.json$/.test(f)) parseLines(read(f));
    else if (f === "rules/yeses.json") parseYeses(read(f));
    else if (f === "config/owner.json") parseOwner(read(f));
    else continue;
    n += 1;
  }
  assert.ok(n >= 6, `read ${n} files`);
});
