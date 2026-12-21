// What is said where a person decides. To an application: one sentence where the rule could not answer, and one where it looked, so
// it can tell a rule that is broken from an issue that is hard, and never hears which way the rule leaned. To the person, on the Brief's card: the true reason, where a rule has no Undo, or reaches outside. Planning's B27 and B28.
// Made-up rules and lines, a stand-in model, and no network.
import assert from "node:assert/strict";
import { test } from "node:test";

import "./agent-imports.ts";

const { band, newDecisionId, newTicketId, questionFingerprint } = await import("@eve-lines/lane");
type Job = import("@eve-lines/lane").Job;
type Line = import("@eve-lines/lane").Line;
type FlagLines = import("@eve-lines/lane").FlagLines;
type Reading = import("@eve-lines/lane").Reading;
const { Experimental_DecisionMockModelV4 } = await import("ai/test");
const { askRule, COULD_NOT_ANSWER, NOT_SETTLED } = await import("../agent/lib/mcp.ts");
const { briefBlocks } = await import("../agent/lib/brief.ts");

const M = "made-up/model-1";
const job = (id: string, form: "flag" | "rate" | undefined, picks: readonly string[], more: Partial<Job> = {}): Job =>
  ({ id, ...(form ? { form } : {}), instructions: "What is it?", floor: "ask", undo: true, outsideEffect: false, options: Object.fromEntries(picks.map((p) => [p, `It is ${p}.`])), list: picks.map((p) => ({ id: p, sentence: `It is ${p}.` })), ...more }) as Job;
const line = (of: Job, more: object = {}): Line =>
  ({ job: of.id, model: M, call: 0.8, file: 0.95, zeroDataRetention: true, signedBy: "made-up-owner", signedAt: "2026-12-10T00:00:00Z", evidence: { model: M, questionFingerprint: questionFingerprint(of), askedAs: of.form === "flag" ? "boolean" : "choice" }, ...more }) as unknown as Line;
const sides = (of: Job, yes: boolean, no: boolean, more: object = {}): FlagLines =>
  ({ job: of.id, model: M, zeroDataRetention: true, askedAs: "boolean", yes: yes ? line(of, { answer: "yes", ...more }) : null, no: no ? line(of, { answer: "no", ...more }) : null }) as unknown as FlagLines;

test("an application hears one sentence where the rule could not answer, another where it looked, and never which side it was", async () => {
  const flag = job("is-odd", "flag", ["yes", "no"]);
  const answering = (yes: number, modelId = M) =>
    new Experimental_DecisionMockModelV4({
      provider: "made-up", modelId: M, supportedQuestionTypes: ["boolean"],
      doDecide: async () => ({ answers: { pick: { type: "boolean", probability: yes } }, usage: { inputTokens: 900, outputTokens: 0 }, warnings: [], providerMetadata: { gateway: { cost: "0.000036" } }, response: { modelId } }) as never,
    });
  const ask = async (model: ReturnType<typeof answering> | null, lines: FlagLines | null) => await askRule(flag, { title: "x", body: "" }, { model, line: lines });
  const [both, onlyYes, onlyNo] = [sides(flag, true, true), sides(flag, true, false), sides(flag, false, true)];
  const left = (why: string, costUsd = 0.000036) => ({ rule: "is-odd", status: "approval required", why, costUsd });
  // The four: whichever way the model leaned, where it answered at all. With no model asked, it cost nothing, and it says so.
  assert.deepEqual(await ask(null, both), left(COULD_NOT_ANSWER, 0), "no model on");
  assert.deepEqual(await ask(answering(0.99), null), left(COULD_NOT_ANSWER, 0), "no line open");
  for (const [what, model] of [["another model, a sure yes", answering(0.99, "made-up/model-2")], ["another model, a sure no", answering(0.01, "made-up/model-2")]] as const) {
    for (const lines of [both, onlyYes, onlyNo]) assert.deepEqual(await ask(model, lines), left(COULD_NOT_ANSWER), what);
  }
  // No score comes from a rule asked as a choice, with the choice and no likelihoods. A yes or no with none is refused by the SDK
  // before the lane reads it, so it is a call that failed, and that is thrown, as ever: nothing was decided.
  const asChoice = (lines: FlagLines) => ({ ...lines, askedAs: "choice", ...Object.fromEntries((["yes", "no"] as const).map((side) => [side, lines[side] && { ...lines[side], evidence: { ...lines[side]!.evidence, askedAs: "choice" } }])) }) as unknown as FlagLines;
  for (const choice of ["yes", "no"]) {
    const unscored = new Experimental_DecisionMockModelV4({ provider: "made-up", modelId: M, supportedQuestionTypes: ["choice"], doDecide: async () => ({ answers: { pick: { type: "choice", choice } }, usage: { inputTokens: 900, outputTokens: 0 }, warnings: [], providerMetadata: { gateway: { cost: "0.000036" } }, response: { modelId: M } }) as never });
    for (const lines of [both, onlyYes, onlyNo]) assert.deepEqual(await askRule(flag, { title: "x", body: "" }, { model: unscored, line: asChoice(lines) }), left(COULD_NOT_ANSWER), `no score, leaning ${choice}`);
  }
  await assert.rejects(ask(answering(Number.NaN), both), /^Error: The model call failed \(AI_InvalidResponseDataError\)\. Nothing was decided\.$/);
  // The two: under the line, and a side with no line. The very same answer for each, and for each way it leaned.
  for (const [what, yes, lines] of [
    ["under the line, leaning yes", 0.6, both], ["under the line, leaning no", 0.4, both], ["only yes signed, and a sure no", 0.02, onlyYes],
    ["only yes signed, and a weak yes", 0.6, onlyYes], ["only no signed, and a sure yes", 0.98, onlyNo], ["only no signed, and a weak no", 0.4, onlyNo],
  ] as const) assert.deepEqual(await ask(answering(yes), lines), left(NOT_SETTLED), what);
  assert.equal(COULD_NOT_ANSWER, "This rule could not answer, so a person decides. That says nothing about the issue.");
  assert.equal(NOT_SETTLED, "No signed line settles this one, so a person decides.");
  // And the signed side still answers: what is held above is the silence, and not a rule that never speaks.
  assert.deepEqual([(await ask(answering(0.99), onlyYes)).status, (await ask(answering(0.01), onlyNo)).status], ["answered", "answered"]);
});

test("what an application can work out from the silence is what the note says, for each way a Flag's lines can stand", () => {
  const flag = { id: "is-odd", form: "flag", undo: true, outsideEffect: false } as unknown as Job;
  const at = (call: number | null) => (call === null ? null : ({ call, file: null }) as unknown as Line);
  /** Of every score there is, in thousandths, how many are left to a person, by the side they lean to. */
  const left = (yes: number | null, no: number | null) => {
    const leans = { yes: 0, no: 0 };
    for (let i = 0; i <= 1000; i += 1) {
      const pick = i >= 500 ? "yes" : "no";
      const { band: was, floor } = band({ pick, probability: (pick === "yes" ? i : 1000 - i) / 1000, modelId: M } as Reading, flag, { model: M, yes: at(yes), no: at(no) } as unknown as FlagLines);
      assert.equal(floor, false, "it looked");
      if (was === "unsure") leans[pick] += 1;
    }
    return leans;
  };
  const always = [left(0.5, null), left(0.4, null), left(0.5, 0.8), left(0.4, 0.8)];
  assert.ok(always.every(({ yes, no }) => yes === 0 && no > 0), "no line at 0.5 or under leaves its own side");
  assert.ok([left(null, 0.5), left(0.8, 0.5)].every(({ yes, no }) => no === 0 && yes > 0), "nor on the other side");
  const { yes: some, no: more } = left(0.8, null);
  assert.ok(some > 0 && more > some, "often: more lean no than yes");
  // Both signed above 0.5: how many of those left lean to the side with the higher line grows with how far apart the two are.
  const share = (yes: number, no: number) => left(yes, no).no / (left(yes, no).yes + left(yes, no).no);
  const apart = [share(0.6, 0.6), share(0.6, 0.61), share(0.6, 0.7), share(0.6, 0.9)];
  assert.ok(apart.every((one, i) => i === 0 || one > apart[i - 1]!) && apart[1]! < 0.55 && apart[3]! > 0.75, `sometimes, and surer the farther apart: ${apart.map((one) => one.toFixed(2)).join(", ")}`);
  assert.ok(Math.abs(left(0.8, 0.8).yes - left(0.8, 0.8).no) <= 1, "at the same line, it tells nothing");
  assert.deepEqual(left(0.5, 0.5), { yes: 0, no: 0 }, "and a Flag like is-bug is never left once it looked");
});

/** The card for one decision, as band() and the lane make its tickets. */
function card(of: Job, lines: Line | FlagLines, pick: string, p: number, shut: readonly string[] = []) {
  const picks = [pick, ...Object.keys(of.options).filter((one) => one !== pick)];
  const reading = { pick, probability: p, confidence: null, ranked: picks, probabilities: Object.fromEntries(picks.map((one, i) => [one, i === 0 ? p : (1 - p) / (picks.length - 1)])), modelId: M } as Reading;
  const { band: at, floor, reason } = band(reading, of, lines);
  const decisionId = newDecisionId();
  const tickets = picks.map((one, rank) => ({ id: newTicketId(), decisionId, rule: of.id, ...(of.form ? { form: of.form } : {}), subject: "made-up/repo#7", pick: one, rank, probability: reading.probabilities[one]!, confidence: null, band: at, floor, undo: of.undo, outsideEffect: of.outsideEffect, modelId: M, createdAt: "2026-12-19T00:00:00.000Z", state: "open" as const }));
  const { blocks } = briefBlocks("made-up/repo", [{ job: of, subject: "made-up/repo#7", title: "It breaks", tickets, line: "yes" in lines ? { yes: lines.yes, no: lines.no } : lines } as never], { shut });
  const text = ((blocks as { block_id?: string; text?: { text: string } }[]).find((b) => b.block_id?.startsWith("lines:card:"))?.text?.text ?? "").split("\n");
  /** The card once a person has picked: its words, and the words of its button, if it has one. */
  const pressed = (choice: string, undone = false) => {
    const after = tickets.map((t) => (t.pick === choice ? { ...t, state: undone ? ("undone" as const) : ("applied" as const), appliedBy: "slack:T0:U0" } : { ...t, state: "superseded" as const }));
    const drawn = briefBlocks("made-up/repo", [{ job: of, subject: "made-up/repo#7", title: "It breaks", tickets: after, line: "yes" in lines ? { yes: lines.yes, no: lines.no } : lines } as never], { shut }).blocks;
    const one = (drawn as { text?: { text: string }; accessory?: { action_id: string; text: { text: string } } }[]).find((b) => /^You (put|said)/.test(b.text?.text ?? ""));
    return { words: one?.text?.text, button: one?.accessory?.text.text ?? null, whole: JSON.stringify(drawn) };
  };
  return { reason, why: text.find((l) => l.startsWith("Lines thinks")), foot: text.at(-1), pressed };
}
const FORMS = [["size", undefined, ["big", "small", "tiny"], "big", "size", "size"], ["hard", "rate", ["easy", "middling", "hard"], "hard", "hard", "hard"], ["is-odd", "flag", ["yes", "no"], "yes", "A yes on is odd", "a yes on is odd"]] as const;

test("a rule with no Undo, or one that reaches outside, says so on its card, at any score, and promises no Undo it does not have", () => {
  for (const [id, form, picks, top, first, then] of FORMS) {
    const lined = (of: Job, more = {}) => (form === "flag" ? sides(of, true, true, more) : line(of, more));
    const presses = form === "flag" ? "Yes puts the label is-odd on the issue on GitHub, as you. No puts nothing on." : "A button puts that label on the issue on GitHub, as you.";
    const [back, none] = form === "flag" ? ["Undo takes either back.", "Lines cannot take either back."] : ["Undo takes it off.", "Lines cannot take it off again."];
    for (const [more, because] of [
      [{ undo: false }, `${first} has no Undo, so it always asks you.`],
      [{ outsideEffect: true }, `What ${then} does reaches outside Lines, so it always asks you.`],
      [{ undo: false, outsideEffect: true }, `${first} has no Undo, and what it does reaches outside Lines, so it always asks you.`],
      // band() looks at the Undo before an option that always asks, and so does the card.
      [{ undo: false, askOnly: [top] }, `${first} has no Undo, so it always asks you.`],
    ] as const) {
      const of = job(id, form, picks, more as Partial<Job>);
      // With a file line, which signing refuses such a rule, and with none, as it is signed.
      for (const file of [0.95, null]) {
        for (const p of [0.99, 0.85, 0.6]) {
          const got = card(of, lined(of, { file }), top, p);
          assert.equal(got.why, `Lines thinks *${top}*, ${Math.round(p * 100)}% sure. ${because}`, `${id} ${JSON.stringify(more)} ${file} ${p}`);
          assert.equal(got.foot, `_${presses} ${"undo" in more ? none : back}_`);
        }
      }
    }
    assert.equal(card(job(id, form, picks, { undo: false }), lined(job(id, form, picks)), top, 0.99).reason, "file-needs-undo", "the code's own reason");
    // And a rule with an Undo that stays inside says what it said.
    const plain = job(id, form, picks);
    assert.match(card(plain, lined(plain), top, 0.85).why!, /puts a label on by itself only at 95% sure or more, so it asks you\.$/);
    assert.match(card(plain, lined(plain, { file: null }), top, 0.99).why!, /never puts a label on by itself, so it asks you\.$/);
    assert.match(card(plain, lined(plain, { file: null }), top, 0.99, [id]).why!, /stopped putting labels on by itself after 3 of its last 20/);
    assert.match(card(job(id, form, picks, { askOnly: [top] }), lined(plain), top, 0.99).why!, /You set \*\w+\* to always ask, so it asks you\.$/);
    assert.equal(card(plain, lined(plain), top, 0.85).foot, `_${presses} ${back}_`);
  }
  // After the press: no button to take it back, and not a word of an Undo. Where there is one, the button is there.
  for (const [id, form, picks, top] of FORMS) {
    for (const choice of [top, picks[1]]) {
      const [without, withOne] = [{ undo: false }, {}].map((more) => {
        const of = job(id, form, picks, more);
        return card(of, form === "flag" ? sides(of, true, true) : line(of), top, 0.85).pressed(choice);
      });
      assert.ok(without!.words !== undefined && without!.words === withOne!.words, `${id}: the same words, for what went on`);
      assert.equal(without!.button, null);
      assert.doesNotMatch(without!.whole, /undo|take (it|your no|\w+) (back|off)|lines:undo/i);
      assert.match(withOne!.button!, /^Take /);
    }
  }
  // A Flag's no puts nothing on, so it needs no Undo and reaches nothing: its words stay. So do a side's with no line.
  const flag = job("is-odd", "flag", ["yes", "no"], { undo: false, outsideEffect: true });
  assert.equal(card(flag, sides(flag, true, true), "no", 0.85).why, "Lines thinks *no*, 85% sure. Your signed line for a no on is odd settles it without you only at 95% sure or more, so it asks you.");
  assert.match(card(flag, sides(flag, false, true), "yes", 0.99).why!, /You have signed no line for a \*yes\* on is odd, so it asks you\./);
});
