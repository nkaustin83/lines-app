// The Brief's cards, drawn from made-up tickets. Each test here failed on the cards of Dec 9.
import assert from "node:assert/strict";
import { test } from "node:test";

import "./agent-imports.ts";
import type { Ticket } from "@eve-lines/lane";

import { briefBlocks, issuesThatFit, MAX_BLOCKS, type BriefItem } from "../agent/lib/brief.ts";
import { jobs } from "../agent/lib/jobs.ts";

const hex = (n: number) => n.toString(16).padStart(24, "0");
let made = 0;

/** One card's tickets: every option, led by `pick`. */
function tickets(rule: string, number: number, options: string[], band: Ticket["band"] = "unsure", more: Partial<Ticket> = {}): Ticket[] {
  const decisionId = `dec_${hex((made += 1))}`;
  return options.map((pick, rank) => ({
    id: `tkt_${hex((made += 1))}`, decisionId, rule, subject: `made-up/sandbox#${number}`, pick, rank, probability: null, confidence: null, band,
    floor: band === "unsure", undo: true, outsideEffect: false, modelId: null, createdAt: "2026-12-10T00:00:00.000Z", state: "open" as const, ...(rank === 0 ? more : {}),
  }));
}

/** An issue as the Brief asks it: one item a rule, in the Brief's own list's order. */
function issue(number: number): BriefItem[] {
  return jobs.map((job) => ({
    job, subject: `made-up/sandbox#${number}`, title: `Issue ${number}`,
    tickets: job.floor === "ask" ? tickets(job.id, number, Object.keys(job.options)) : [],
  }));
}
const item = (rule: string, list: Ticket[], title = "A title"): BriefItem => ({ job: jobs.find((job) => job.id === rule)!, subject: "made-up/sandbox#2", title, tickets: list });
const draw = (items: BriefItem[], options = {}) => briefBlocks("made-up/sandbox", items, options).blocks as any[];
const buttons = (blocks: any[]) => blocks.filter((b) => b.type === "actions");
const words = (blocks: any[]) => JSON.stringify(blocks);

test("the count is the decisions shown", () => {
  for (const n of [1, 2, 3]) {
    const blocks = draw(Array.from({ length: n }, (_, i) => issue(i + 1)).flat());
    const said = Number(/ (\d+) decisions?\./.exec(blocks[0].text.text)?.[1]);
    assert.equal(said, buttons(blocks).length, `${n} issues`);
  }
  assert.match(draw([item("type", tickets("type", 2, ["bug", "enhancement"]))])[0].text.text, / 1 decision\./);
  assert.match(draw([])[0].text.text, /No new issues\./);
});

test("no Brief goes over Slack's 50 blocks, and one with more says how many issues wait", () => {
  for (const n of [1, 7, 8, 9, 50, 150]) {
    const blocks = draw(Array.from({ length: n }, (_, i) => issue(i + 1)).flat());
    assert.ok(blocks.length <= MAX_BLOCKS, `${n} issues make ${blocks.length} blocks`);
    const shown = new Set(buttons(blocks).flatMap((b) => /#\d+/.exec(words([blocks[blocks.indexOf(b) - 1]]))?.[0])).size;
    const waits = Number(/(\d+) more issues? waits? for the next Brief/.exec(words(blocks))?.[1] ?? 0);
    assert.equal(shown + waits, n, `${n} issues: ${shown} shown, ${waits} wait`);
  }
  assert.equal(MAX_BLOCKS, 50);
  assert.ok(issuesThatFit(3) * 3 * 2 <= MAX_BLOCKS);
});

test("an unsure card offers three, and every other option behind one list", () => {
  const area = jobs.find((job) => job.id === "area")!;
  const all = tickets("area", 2, Object.keys(area.options));
  const blocks = draw([item("area", all)]);
  assert.equal(buttons(blocks)[0].elements.length, 3);
  const list = blocks[1].accessory;
  assert.equal(list.type, "static_select");
  const offered = [...buttons(blocks)[0].elements.map((e: any) => e.value), ...list.options.map((o: any) => o.value)];
  assert.deepEqual(offered.slice(0, -1), all.map((t) => t.id), "every option, once each, in order");
  assert.equal(offered.at(-1), `none:${all[0]!.decisionId}`);
});

test("a likely card leads with its pick, and offers every other option behind Not this", () => {
  const all = tickets("type", 2, ["enhancement", "bug", "registry-request"], "likely");
  const [, card, actions] = draw([item("type", all)]);
  assert.ok(card.text.text.startsWith("Looks like *enhancement*."));
  assert.deepEqual(actions.elements.map((e: any) => e.text.text), ["Add enhancement"]);
  assert.equal(card.accessory.placeholder.text, "Not this");
  assert.deepEqual(card.accessory.options.map((o: any) => o.text.text), ["Add bug", "Add registry-request", "None of these"]);
});

test("each card leads with a call or a question, and has one verb", () => {
  const blocks = draw([...issue(1), item("type", tickets("type", 2, ["bug", "enhancement"], "likely"))]);
  const verbs = buttons(blocks).map((b) => new Set(b.elements.map((e: any) => e.text.text.split(" ")[0])));
  assert.ok(verbs.length >= 4);
  for (const v of verbs) assert.deepEqual([...v], ["Add"]);
  for (const b of buttons(blocks)) assert.match(blocks[blocks.indexOf(b) - 1].text.text, /^(Looks like \*|\*Which label fits\?\*)/);
  // Which rule a card is for is on the card: three cards on one issue do not read alike.
  const heads = buttons(blocks).slice(0, 3).map((b) => blocks[blocks.indexOf(b) - 1].text.text);
  assert.equal(new Set(heads).size, 3);
});

test("cards that need nothing sit in one folded group", () => {
  const blocks = draw([...issue(1), ...issue(2), { ...item("type", []), labeled: true }]);
  const groups = blocks.filter((b) => b.type === "container");
  assert.equal(groups.length, 1);
  assert.deepEqual([groups[0].is_collapsible, groups[0].default_collapsed], [true, true]);
  assert.match(groups[0].title.text, /: 3$/);
  assert.match(words(groups), /has proof\*: adds nothing\. #1, #2/);
  assert.match(words(groups), /type\*: already labeled\. #2/);
  assert.equal(draw([...issue(1)], { fold: false }).filter((b) => b.type === "container").length, 0);
});

test("cards open in the order they are given, which is the Brief's list's", () => {
  const order = (items: BriefItem[]) => draw(items).flatMap((b) => /The ([a-z ]+) of \*#1\*/.exec(b.text?.text ?? "")?.[1] ?? []);
  const asks = jobs.filter((job) => job.floor === "ask").map((job) => job.id.replace(/-/g, " "));
  assert.deepEqual(order(issue(1)), asks);
  assert.deepEqual(order(issue(1).toReversed()), asks.toReversed());
});

test("an answered card says what was done, with Undo, and an undone one says so", () => {
  const added = draw([item("type", tickets("type", 2, ["bug", "enhancement"], "likely", { state: "applied", appliedBy: "slack:T:U", appliedAt: "2026-12-10T00:00:00.000Z" }))]);
  assert.match(added[1].text.text, /^Added \*bug\* to #2\./);
  assert.deepEqual([added[1].accessory.text.text, added[1].accessory.action_id], ["Undo", "lines:undo"]);
  assert.equal(buttons(added).length, 0);
  assert.match(added[0].text.text, /Nothing left to decide/);
  const undone = draw([item("type", tickets("type", 2, ["bug"], "likely", { state: "undone", appliedBy: "x", appliedAt: "2026-12-10T00:00:00.000Z", undoneBy: "x", undoneAt: "2026-12-10T00:00:00.000Z" }))]);
  assert.match(undone[1].text.text, /^Took \*bug\* off #2\./);
  assert.equal(undone[1].accessory, undefined);
});

test("what the app filed sits under Filed for you, with Undo", () => {
  const blocks = draw([item("type", tickets("type", 2, ["bug"], "sure", { state: "applied", appliedBy: "lines:morning-brief", appliedAt: "2026-12-10T00:00:00.000Z" }))]);
  assert.equal(blocks[1].text.text, "*Filed for you*");
  assert.equal(blocks[2].accessory.text.text, "Undo");
});

test("a rule that adds no label never asks: what it found sits in the folded group", () => {
  const flag = (band: Ticket["band"]) => ({ ...item("has-proof", tickets("has-proof", 2, ["shows", "does-not-show"], band)), acts: false });
  const blocks = draw([flag("likely")]);
  assert.equal(buttons(blocks).length, 0);
  assert.match(words(blocks), /has proof\*: looks like \*shows\*\. #2/);
  assert.match(blocks[0].text.text, /Nothing left to decide/);
  assert.match(words(draw([flag("unsure")])), /has proof\*: not sure\. #2/);
});

test("a rule whose file line shut says so, and still fits", () => {
  const blocks = draw(Array.from({ length: 60 }, (_, i) => issue(i + 1)).flat(), { shut: ["type"] });
  assert.match(words(blocks), /\*type\* stopped filing by itself: 3 of its last 20 were undone\. It asks now, until you reopen it\./);
  assert.ok(blocks.length <= MAX_BLOCKS);
  assert.doesNotMatch(words(draw(issue(1))), /stopped filing/);
});

test("an issue's words cannot call anyone or break a card", () => {
  const blocks = draw([item("type", tickets("type", 2, ["bug"]), `<!channel> <@U1> & ${"x".repeat(4000)}`)]);
  assert.doesNotMatch(words(blocks), /<!channel>|<@U1>/);
  for (const b of blocks) if (b.text) assert.ok(b.text.text.length <= 3000);
});
