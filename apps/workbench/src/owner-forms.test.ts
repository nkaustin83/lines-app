// An owner who claimed Lines by email accepts, converts, and signs on the hosted page: C12 break 7, Dec 17. Their
// config/owner.json is { github: null, lines: "lines:<id> <name>" }, as packages/rules/src/owner.ts writes it from the setup page,
// and the page read config.github alone, so Convert said "Nobody can accept yet". Here the page's own reader and its gate
// take what packages/rules writes for such an owner.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";

import { convert, giveYes, readRuleset as rulesRead } from "@eve-lines/rules";
import { parseRule } from "@eve-lines/shapes";

import { files, json, labelsOf, lineOf, ruleOf } from "../../../packages/rules/test/made-up.ts";
import { roleOf, signerOf } from "../server/sign-in.ts";
import { ownerFormsOf, pageOwner } from "./owner-forms.ts";
import { readRuleset, rulesOf } from "./ruleset/read.ts";
import { mayAccept } from "./seam/only-owner.ts";

// The boundaries check's own reading, by the script's files, which have no types. The public copy has no such folder, and no such check.
const CHECKED = existsSync(new URL("../../../scripts/", import.meta.url));
const script = async (name: string) => (await import(new URL(`../../../scripts/lib/${name}.mjs`, import.meta.url).href)) as Record<string, any>;
const [{ yesesProblems, lastSign }, { acceptanceProblem }, { CHECKS }] = (CHECKED ? await Promise.all(["yeses", "accept", "signatures"].map(script)) : [{}, {}, {}]) as [any, any, any];

const ACCOUNT = "lines:Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu C12 Owner";
/** How the server writes them now, by signerOf: the same id, their name as it reads today. */
const SIGNED_IN = "lines:Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu C12 owner";
/** And how the page knows them: by the id alone. */
const KNOWN = "lines:Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu Lines account";
const EMAIL_OWNER = { github: null, lines: ACCOUNT };
const AT = "2026-12-17T09:00:00-06:00";
const LATER = "2026-12-17T09:05:00-06:00";
const person = (id: string) => ({ kind: "person", id });
/** What a yes changes, laid over the files, as packages/rules' withChange does. */
const withChange = (at: Record<string, string>, change: Record<string, string | null>) => Object.fromEntries(Object.entries({ ...at, ...change }).filter((e): e is [string, string] => e[1] !== null));

test("the page's owner: an email owner by their Lines account, a GitHub owner by their handle, and one the server says owns it", () => {
  const email = pageOwner({ owners: ownerFormsOf(EMAIL_OWNER), handle: SIGNED_IN, role: "owner" });
  // They act by their account's id, whatever the name: what this browser keeps for them goes by it, own-keys.ts.
  assert.deepEqual([email.owner, email.me], [ACCOUNT, KNOWN]);
  assert.deepEqual(mayAccept(person(email.me), email.owner), { ok: true });
  // Renamed since, or written in other letters: one person by the id.
  assert.equal(pageOwner({ owners: [ACCOUNT], handle: "lines:Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu Someone Else", role: "owner" }).me, KNOWN);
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
    assert.equal(p.me, handle.replace(/^(lines:\S+) .*/, "$1 Lines account"));
    assert.equal(mayAccept(person(p.me), p.owner).ok, false, handle);
  }
  // Planted: the page's old read, config.github alone, refuses the email owner, as copy 2 did.
  assert.deepEqual(mayAccept(person(SIGNED_IN), EMAIL_OWNER.github ?? undefined), { ok: false, why: "Nobody can accept yet: Lines has no owner set. Nothing changed." });
});

test("an email owner's Convert, yes, and signed lines read as theirs on the page, written in their Lines form", async () => {
  let at = files({}, { "config/owner.json": json(EMAIL_OWNER) });
  const { forms } = pageOwner({ owners: ownerFormsOf(EMAIL_OWNER), handle: SIGNED_IN, role: "owner" });
  // Convert: one press saves the draft and accepts it, as the hosted page's press does.
  const made = await convert(at, { rule: ruleOf("size"), labels: labelsOf() }, { by: SIGNED_IN, at: AT, via: "hosted", proved: true });
  assert.ok(made.ok, made.ok ? "" : made.why);
  at = withChange(at, made.files);
  const rule = parseRule(JSON.parse(at["rules/size/rule.json"] as string));
  assert.equal(rule.acceptedBy, ACCOUNT);
  assert.equal(rulesOf(await readRuleset(at, null, forms), forms[0]!).find((i) => i.rule.id === "size")?.state, "accepted");
  // Signing its lines, by the hosted yes.
  const signed = await giveYes(at, { kind: "sign", rule: "size", line: await lineOf(rule) }, { by: SIGNED_IN, at: LATER, typed: "size", via: "hosted", proved: true });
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

// The orchestrator's question of Dec 20: an owner with no GitHub, set up when a name that is an address was written with its "@" as a
// space. config/owner.json, the setup page's setting and the record have those older words; the server writes them now with no name.
test("an owner kept in the older words is the owner after the update, and their rules, their lines and their next yeses all hold", async () => {
  const id = "Xk3v9QmT2pLr8sWb1nYc4dHf6gJa0eZu";
  const [WAS, NOW] = [`lines:${id} bo at-google.example`, signerOf({ id, name: "bo@at-google.example" })!];
  assert.equal(NOW, KNOWN);
  // 1. The server takes them for the owner, by the setting or by owner.json, and no one else.
  const person = { id, name: "bo@at-google.example", email: "bo@at-google.example", emailVerified: true } as never;
  const outside = (more: object) => ({ env: { LINES_ADMINS: "bo@at-google.example" }, auth: () => null, owner: null, ownerLines: null, ...more }) as never;
  assert.equal(roleOf(outside({ env: { LINES_OWNER_ACCOUNT: WAS } }), person), "owner");
  assert.equal(roleOf(outside({ ownerLines: WAS }), person), "owner");
  assert.equal(roleOf(outside({ env: { LINES_OWNER_ACCOUNT: WAS } }), { ...(person as object), id: "someoneElse1" } as never), "waiting");
  for (const owners of [[WAS], []]) {
    const p = pageOwner({ owners, handle: NOW, role: "owner" });
    assert.deepEqual(mayAccept({ kind: "person", id: p.me }, p.owner), { ok: true });
  }

  // Set up, accepted and signed in the older words.
  let at = files({ size: ruleOf("size") }, { "config/owner.json": json({ github: null, lines: WAS }) });
  const came: { message: string; files: string[] }[] = [];
  const press = async (by: string, time: string, ask: object, typed?: string) => {
    const r = await giveYes(at, ask as never, { by, at: time, via: "hosted", proved: true, ...(typed ? { typed } : {}) });
    assert.ok(r.ok, r.ok ? "" : r.why);
    at = withChange(at, r.files);
    came.push({ message: r.message, files: Object.keys(r.files) });
    return holds();
  };
  const yesesNow = () => JSON.parse(at["rules/yeses.json"] as string).yeses as { by: string; at: string; kind: string }[];
  /** 2. The rule as the page and packages/rules read it, and the boundaries check's own reading of the record, the mark and the lines. */
  const holds = async () => {
    const owner = ownerFormsOf(JSON.parse(at["config/owner.json"] as string));
    const brought = (y: { at: string }) => came.find((c) => c.message.endsWith(` at ${y.at}`)) ?? null;
    if (CHECKED) assert.deepEqual(yesesProblems(yesesNow(), null, owner, brought), []);
    const rule = parseRule(JSON.parse(at["rules/size/rule.json"] as string));
    if (CHECKED) assert.equal(acceptanceProblem(rule, { yeses: yesesNow(), owner }, null), null);
    if (CHECKED) for (const l of JSON.parse(at["rules/size/lines.json"] ?? '{"lines":[]}').lines) for (const c of CHECKS) if (rule.acceptedBy) assert.equal(c.problem(l, { yeses: yesesNow(), answers: null, owner }, lastSign(yesesNow(), "size", l.answer)), null, c.name);
    const { forms } = pageOwner({ owners: owner, handle: NOW, role: "owner" });
    const item = rulesOf(await readRuleset(at, null, forms), forms[0]!).find((i) => i.rule.id === "size")!;
    const rules = (await rulesRead(at)).rules.find((r) => r.id === "size")!;
    assert.equal(item.state, rules.state);
    return [rules.state, rules.off] as const;
  };
  const words = (await rulesRead(at)).rules[0]!.words;
  const line = await lineOf(ruleOf("size"), {}, { measuredAt: "2026-12-10T10:00:00.000Z" });
  assert.deepEqual(await press(WAS, "2026-12-10T09:00:00-06:00", { kind: "accept", rule: "size", words }), ["accepted", false]);
  assert.deepEqual(await press(WAS, "2026-12-10T09:05:00-06:00", { kind: "sign", rule: "size", line }, "size"), ["signed", false]);

  // 3. Updated: each next yes is given in the words of now, beside the older ones. The last sign is of other lines.
  const other = await lineOf(ruleOf("size"), { call: 0.9 }, { measuredAt: "2026-12-20T10:00:00.000Z" });
  const signs = { kind: "sign", rule: "size", line: other };
  const NEXT = [[{ kind: "off", rule: "size" }, ["signed", true]], [{ kind: "on", rule: "size" }, ["signed", false]], [{ kind: "reopen", rule: "size" }, ["signed", false]], [signs, ["signed", false], "size"], [{ kind: "undo", rule: "size", words }, ["draft", false]], [{ kind: "accept", rule: "size", words }, ["signed", false]], [{ ...signs, line: { ...other, call: 0.85 } }, ["signed", false], "size"]] as const;
  for (const [i, [ask, after, typed]] of NEXT.entries()) assert.deepEqual(await press(NOW, `2026-12-20T10:0${i}:00-06:00`, ask, typed), after, ask.kind);
  assert.equal(JSON.parse(at["rules/size/lines.json"] as string).lines[0].call, 0.85);

  // The two forms side by side, as they are once owner.json is in the words of now: the older yeses still hold, and so does the next.
  at = { ...at, "config/owner.json": json({ github: null, lines: NOW }) };
  assert.deepEqual(await holds(), ["signed", false]);
  assert.deepEqual(await press(NOW, "2026-12-20T11:00:00-06:00", { kind: "off", rule: "size" }), ["signed", true]);
  assert.deepEqual([...new Set(yesesNow().map((y) => y.by))], [WAS, NOW]);
  // The same name under another id is no one here.
  const not = await giveYes(at, { kind: "on", rule: "size" } as never, { by: "lines:someoneElse1 Lines account", at: "2026-12-20T11:01:00-06:00" });
  assert.equal(not.ok, false);
});
