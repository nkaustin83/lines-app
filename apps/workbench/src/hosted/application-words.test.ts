import assert from "node:assert/strict";
import { test } from "node:test";

import { KEY_MCP_PATH, MCP_PATH } from "../../server/agent-access.ts";
import type { Application } from "../../server/agent-routes.ts";
import { ASKS_A_MINUTE } from "../../server/asks.ts";
import { APPS, calledFor, connected, endsWith, ENTRY, factsOf, keyAddress, money, MOST_A_MINUTE, nothingOn, OTHER, sayThis, signInAddress } from "./application-words.ts";

const ORIGIN = "https://lines.example";
// Put together here, so no whole one is written down.
const KEY = `lines_${"a".repeat(64)}`;
const [claude, codex, script] = APPS as [(typeof APPS)[number], (typeof APPS)[number], (typeof APPS)[number]];

test("the addresses, and the guard's number, are the server's own", () => {
  assert.deepEqual([keyAddress(ORIGIN), signInAddress(ORIGIN)], [ORIGIN + KEY_MCP_PATH, ORIGIN + MCP_PATH]);
  assert.equal(MOST_A_MINUTE, ASKS_A_MINUTE);
});

test("Claude Code gets a key first: one command, with the header last, as its own help has it; sign-in under it, with no secret", () => {
  assert.deepEqual([claude.name, claude.first], ["Claude Code", "key"]);
  assert.equal(claude.key(ORIGIN, KEY).text, `claude mcp add --transport http --scope user lines-key https://lines.example/eve/v1/mcp-key --header "Authorization: Bearer ${KEY}"`);
  // The same command as before Phase J, and as the README's step 7.
  assert.equal(claude.signIn!(ORIGIN).text, "claude mcp add --transport http --scope user lines https://lines.example/eve/v1/mcp; claude mcp login lines");
  assert.match(JSON.stringify(claude.key(ORIGIN, KEY).paste), /If it says lines-key already exists.*claude mcp remove lines-key --scope user/);
});

test("Codex signs in first, by its add alone, which asks for Allow once; its key goes in its settings file, with no variable to set", () => {
  assert.deepEqual([codex.name, codex.first], ["Codex", "signed-in"]);
  assert.equal(codex.signIn!(ORIGIN).text, "codex mcp add lines --url https://lines.example/eve/v1/mcp");
  // An older Codex adds the entry and stops, with no word of a sign-in, so the page says what to do.
  assert.equal(codex.signIn!(ORIGIN).paste.at(-1)!.join(""), "If Codex does not open your browser, it may be an older one. Update it and paste this again, or press Use a key instead.");
  assert.equal(codex.key(ORIGIN, KEY).text, `[mcp_servers.lines-key]\nurl = "https://lines.example/eve/v1/mcp-key"\nhttp_headers = { "Authorization" = "Bearer ${KEY}" }`);
});

test("a script, and anything else, get the key address and the header; anything else gets the sign-in address too, and is told it is not tried", () => {
  for (const app of [script, OTHER]) assert.equal(app.key(ORIGIN, KEY).text, `Address: https://lines.example/eve/v1/mcp-key\nHeader: Authorization: Bearer ${KEY}`);
  const words = JSON.stringify(OTHER.key(ORIGIN, KEY).paste);
  assert.match(words, /only sign in.*https:\/\/lines\.example\/eve\/v1\/mcp"/);
  assert.match(words, /No one has tried it with Lines yet/);
});

test("no block has && in it, for Windows PowerShell 5.1; no sign-in has a key or a header; the two entries never share a name", () => {
  for (const app of [...APPS, OTHER]) {
    assert.doesNotMatch(app.key(ORIGIN, KEY).text, /&&/);
    assert.equal(app.key(ORIGIN, KEY).text.split(KEY).length, 2, "the key, once");
    if (app.signIn) assert.doesNotMatch(app.signIn(ORIGIN).text, /&&|--header|Bearer|lines-key/);
  }
  assert.notEqual(ENTRY.key, ENTRY["signed-in"]);
});

test("what to type names the entry this block adds, and the first rule that is on here, whatever its type", () => {
  assert.equal(sayThis(claude, "key", "urgency"), 'Open a new Claude Code session and say: Use lines-key to ask urgency about this issue: "The export button does nothing."');
  assert.equal(sayThis(codex, "signed-in", "is-bug"), 'Open a new Codex session and say: Use lines to ask is-bug about this issue: "The export button does nothing."');
  assert.match(sayThis(claude, "key", undefined)!, /to ask one of its rules about this issue/);
  assert.equal(sayThis(script, "key", "is-bug"), null);
});

test("the name in the box is never one this person has already", () => {
  assert.equal(calledFor(claude, []), "Claude Code, laptop");
  assert.equal(calledFor(claude, ["Claude Code, laptop", "Claude Code, laptop 2"]), "Claude Code, laptop 3");
});

const a = (more: Partial<Application> = {}): Application => ({ way: "key", id: "k", name: "Claude Code, laptop", first: "lines_abcd", since: "2026-12-20T16:38:00Z", early: false, asks: 0, spent: 0, unsaid: 0, last: null, stopped: null, ...more });
const last = { at: "2026-12-20T20:15:00Z", rule: "is-bug" };
const BEGAN = "2026-12-20T12:00:00Z";
test("a row says how it got in and who made it, the last ask, how many, and what they cost", () => {
  const [made, asked] = factsOf(a({ asks: 14, spent: 0.000504, last }), BEGAN);
  assert.match(made!, /^A key\. You made it Dec 20, /);
  assert.match(asked!, /^Last asked is-bug, Dec 20, .+\. 14 asks, \$0\.0005\.$/);
  assert.match(factsOf(a({ way: "signed-in", by: "Dana Reyes", from: "agent.example", elsewhere: true, sentTo: ["far.example"] }), BEGAN)[0]!, /^Dana Reyes signed it in Dec 20, .+\. Named by agent\.example\. Its sign-in goes to far\.example, not this computer\.$/);
  assert.match(factsOf(a({ asks: 1, spent: 0.000036, last: { ...last, rule: null } }), BEGAN)[1]!, /^Last asked for a rule that is not on, .+\. 1 ask, \$0\.000036\.$/);
});

test("a cost that was not said is never 0: it is said to be left out, or that none was said", () => {
  assert.match(factsOf(a({ asks: 9, spent: 0.0003, unsaid: 1, last }), BEGAN)[1]!, /9 asks, \$0\.0003\. One of them did not say what it cost, so it is not in that sum\.$/);
  assert.match(factsOf(a({ asks: 9, spent: 0.0003, unsaid: 3, last }), BEGAN)[1]!, /3 of them did not say what they cost, so they are not in that sum\.$/);
  assert.match(factsOf(a({ asks: 2, unsaid: 2, last }), BEGAN)[1]!, /2 asks\. None of them said what it cost\.$/);
  assert.match(factsOf(a({ asks: 1, unsaid: 1, last }), BEGAN)[1]!, /1 ask\. It did not say what it cost\.$/);
  assert.deepEqual([money(0), money(0.000036), money(0.0022), money(3.114)], ["$0", "$0.000036", "$0.0022", "$3.11"]);
});

test("one connected before Lines counted says when counting began, never that it has not asked; a new one says it has not", () => {
  assert.equal(factsOf(a(), BEGAN)[1], "It has not asked yet.");
  assert.equal(factsOf(a({ way: "signed-in" }), null).length, 1, "and where nothing is counted yet, nothing is said of asks");
  const early = factsOf(a({ early: true }), BEGAN)[1]!;
  assert.equal(early, "Lines began to count asks on Dec 20. None since then.");
  assert.match(factsOf(a({ early: true, asks: 3, spent: 0.0001, last }), BEGAN)[1]!, /3 asks since Dec 20, \$0\.0001\.$/);
});

test("one the guard stopped says so and when; one the owner ended says who, when, and how to connect again", () => {
  assert.match(factsOf(a({ stopped: "2026-12-20T21:10:00Z" }), BEGAN)[2]!, /^Stopped at 60 asks a minute, Dec 20, /);
  const [only, ...more] = factsOf(a({ ended: "2026-12-20T21:10:00Z", asks: 4, last }), BEGAN);
  assert.equal(more.length, 0);
  assert.match(only!, /^Disconnected by the owner, Dec 20, .+\. It can no longer ask\. To connect it again, press Connect an application and make a new key\.$/);
});

test("the owner, ending another person's, is told whose it is and what they will see; what is said is true of each way in", () => {
  assert.equal(endsWith(a()), "If you disconnect it, its next ask is refused.");
  assert.equal(endsWith(a({ by: "Dana Reyes" })), "This one is Dana Reyes's. If you disconnect it, its next ask is refused. They will see that you disconnected it, and they can connect again unless you take them off this Lines.");
  assert.match(endsWith(a({ by: "Dana Reyes", way: "signed-in" })), /Lines does not tell them, and they can connect it again unless/);
});

test("with no rule on, only the owner is told to sign one; Connected names the rule, or says that it is not on; no em dash anywhere", () => {
  assert.match(nothingOn(true), /Sign one on the Rules page first\.$/);
  assert.match(nothingOn(false), /This Lines' owner signs one first\.$/);
  assert.deepEqual([connected("is-bug"), connected(null)], ["It asked is-bug.", "It asked for a rule that is not on here, so nothing was decided."]);
});
