// The Brief's cards, drawn from made-up tickets. Each test here failed on the cards of Dec 9.
import assert from "node:assert/strict";
import { test } from "node:test";

import "./agent-imports.ts";
import { optionList, type Ticket } from "@eve-lines/lane";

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

/** An issue as the Brief asks it: one item a rule, in the Brief's own list's order. `of` narrows it to the Sorts. */
function issue(number: number, of = jobs): BriefItem[] {
  return of.map((job) => ({
    job, subject: `made-up/sandbox#${number}`, title: `Issue ${number}`,
    tickets: job.floor === "ask" ? tickets(job.id, number, optionList(job).map((o) => o.id)) : [],
  }));
}
const sorts = jobs.filter((job) => job.form === undefined);
const item = (rule: string, list: Ticket[], title = "A title"): BriefItem => ({ job: jobs.find((job) => job.id === rule)!, subject: "made-up/sandbox#2", title, tickets: list });
const draw = (items: BriefItem[], options = {}) => briefBlocks("made-up/sandbox", items, options).blocks as any[];
const buttons = (blocks: any[]) => blocks.filter((b) => b.type === "actions");
const words = (blocks: any[]) => JSON.stringify(blocks);

test("the header counts the issues, what Lines put on by itself, and the questions that need you", () => {
  for (const n of [1, 2, 3]) {
    const blocks = draw(Array.from({ length: n }, (_, i) => issue(i + 1)).flat());
    const said = Number(/ (\d+) questions? needs? you\./.exec(blocks[0].text.text)?.[1]);
    assert.equal(said, buttons(blocks).length, `${n} issues`);
    assert.match(blocks[0].text.text, new RegExp(`\\* ${n} issues?\\.`));
    // Each card says what its buttons do.
    for (const b of buttons(blocks)) assert.ok(blocks[blocks.indexOf(b) - 1].text.text.match(/_(A button puts that label on the issue on GitHub, as you\. Undo takes it off\.|Yes puts the label needs-docs on the issue on GitHub, as you\. No puts nothing on\. Undo takes either back\.)_$/));
  }
  assert.match(draw([item("type", tickets("type", 2, ["bug", "enhancement"]))])[0].text.text, /\* 1 issue\. 1 question needs you\.$/);
  const filed = { state: "applied" as const, appliedBy: "lines:morning-brief", appliedAt: "2026-12-10T00:00:00.000Z" };
  assert.match(draw([item("type", tickets("type", 2, ["bug"], "sure", filed))])[0].text.text, /1 issue\. Lines put 1 label on by itself, on lines you signed\. Nothing needs you\.$/);
  assert.match(draw([])[0].text.text, /No new issues\.$/);
  // No rule in the Brief, C12 and Phase H: the head says so, and what to do. With rules, nothing new is still "No new issues".
  assert.match(draw([], { noRules: true })[0].text.text, /^\*Brief for made-up\/sandbox\.\* No rule runs in the Brief now\. On the Rules page, accept one that runs in the Brief, turn one on, or move one into the Brief, and the Brief reads issues for it\.$/);
  assert.equal(briefBlocks("made-up/sandbox", [], { noRules: true }).text, "Brief for made-up/sandbox. No rule runs in the Brief now. On the Rules page, accept one that runs in the Brief, turn one on, or move one into the Brief, and the Brief reads issues for it.");
  assert.match(draw([], { noRules: false })[0].text.text, /No new issues\.$/);
  assert.doesNotMatch(JSON.stringify(draw([item("type", tickets("type", 2, ["bug", "enhancement"]))], { noRules: true })), /No rule runs in the Brief/, "a Brief with cards says its counts");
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

test("an unsure card offers three, every other option behind one list, and a way to leave it", () => {
  const area = jobs.find((job) => job.id === "area")!;
  const all = tickets("area", 2, Object.keys(area.options));
  const blocks = draw([item("area", all)]);
  const [card, actions] = [blocks[1], buttons(blocks)[0]];
  assert.deepEqual(actions.elements.map((e: any) => e.text.text), [...all.slice(0, 3).map((t) => `Put ${t.pick} on #2`), "Leave #2 as it is"]);
  assert.equal(card.accessory.type, "static_select");
  const offered = [...actions.elements.slice(0, 3).map((e: any) => e.value), ...card.accessory.options.map((o: any) => o.value)];
  assert.deepEqual(offered, all.map((t) => t.id), "every option, once each, in order");
  assert.equal(actions.elements.at(-1).value, `none:${all[0]!.decisionId}`);
  // Each option in the list says what it means.
  for (const [i, o] of card.accessory.options.entries()) assert.ok(o.text.text.startsWith(`${all[i + 3]!.pick}: ${area.options[all[i + 3]!.pick]!.slice(0, 20)}`));
});

test("a card says what Lines thinks, how sure, why it asks you, and what each option means", () => {
  const priority = jobs.find((job) => job.id === "priority")!;
  const [p2, p1, p0] = tickets("priority", 1, ["p2", "p1", "p0"], "unsure", { floor: false, probability: 0.66 });
  const asked = (line: BriefItem["line"], shut: string[] = []) => draw([{ ...item("priority", [p2!, p1!, p0!], "Export to CSV drops the last row"), subject: "made-up/sandbox#1", line }], { shut }).find((b) => b.text?.text.startsWith("*Priority of")).text.text as string;
  const text = asked({ call: 0.81, file: 0.85 });
  assert.match(text, /^\*Priority of #1\*, Export to CSV drops the last row\n/);
  assert.match(text, /Lines thinks \*p2\*, 66% sure\. Your signed line for priority puts a label on by itself only at 85% sure or more, so it asks you\./);
  for (const pick of ["p2", "p1", "p0"]) assert.ok(text.includes(`\u2022 *${pick}*: ${priority.options[pick]}`), pick);
  assert.match(asked({ call: 0.95, file: null }), /Your signed line for priority never puts a label on by itself, so it asks you\./);
  assert.match(asked({ call: 0.81, file: 0.85 }, ["priority"]), /priority stopped putting labels on by itself after 3 of its last 20 were taken back, so it asks you\./);
  const floor = tickets("priority", 1, ["p0", "p1", "p2"]);
  assert.match(draw([{ ...item("priority", floor), line: null }])[1].text.text, /No line is signed for priority, so Lines asks you about every issue\./);
});

test("a likely card leads with its pick, every other option behind its list, and a way to leave it", () => {
  const all = tickets("type", 2, ["enhancement", "bug", "registry-request"], "likely");
  const blocks = draw([item("type", all)]);
  const [card, actions] = [blocks[1], buttons(blocks)[0]];
  assert.deepEqual(actions.elements.map((e: any) => [e.text.text, e.style]), [["Put enhancement on #2", "primary"], ["Leave #2 as it is", undefined]]);
  assert.equal(card.accessory.placeholder.text, "Another type");
  assert.deepEqual(card.accessory.options.map((o: any) => o.text.text.split(":")[0]), ["bug", "registry-request"]);
});

test("each card names its rule and its issue, and each button says which label goes on which issue", () => {
  const blocks = draw([...issue(1, sorts), item("type", tickets("type", 2, ["bug", "enhancement"], "likely"))]);
  assert.ok(buttons(blocks).length >= 4);
  for (const b of buttons(blocks)) {
    const number = /#\d+/.exec(blocks[blocks.indexOf(b) - 1].text.text)![0];
    for (const e of b.elements) assert.match(e.text.text, new RegExp(`^(Put [a-z0-9-]+ on|Leave) ${number}( as it is)?$`));
  }
  // Three cards on one issue do not read alike.
  const heads = buttons(blocks).slice(0, 3).map((b) => blocks[blocks.indexOf(b) - 1].text.text.split("\n")[0]);
  assert.equal(new Set(heads).size, 3);
});

test("cards that need nothing sit in one folded group", () => {
  const blocks = draw([...issue(1), ...issue(2), { ...item("type", []), labeled: true }]);
  const groups = blocks.filter((b) => b.type === "container");
  assert.equal(groups.length, 1);
  assert.deepEqual([groups[0].is_collapsible, groups[0].default_collapsed], [true, true]);
  assert.match(groups[0].title.text, /: 3$/);
  assert.match(words(groups), /has proof\*: no line is signed, so it adds nothing\. #1, #2/);
  assert.match(words(groups), /type\*: already labeled\. #2/);
  assert.equal(draw([...issue(1)], { fold: false }).filter((b) => b.type === "container").length, 0);
});

test("cards open in the order they are given, which is the Brief's list's", () => {
  const order = (items: BriefItem[]) => draw(items).flatMap((b) => /^\*([A-Za-z ]+)(?: of|,) #1\*/.exec(b.text?.text ?? "")?.[1]?.toLowerCase() ?? []);
  const asks = jobs.filter((job) => job.floor === "ask").map((job) => job.id.replace(/-/g, " "));
  assert.deepEqual(order(issue(1)), asks);
  assert.deepEqual(order(issue(1).toReversed()), asks.toReversed());
});

test("an answered card says what is on GitHub now, with a button to take it off, and an undone one says so", () => {
  const mine = { state: "applied" as const, appliedBy: "slack:T:U", appliedAt: "2026-12-10T00:00:00.000Z" };
  const added = draw([item("type", tickets("type", 2, ["bug", "enhancement"], "likely", mine))]);
  assert.equal(added[1].text.text, "You put *bug* on #2 on GitHub.\n_*bug*: Something is broken or behaves the wrong way._");
  assert.deepEqual([added[1].accessory.text.text, added[1].accessory.action_id], ["Take bug off #2", "lines:undo"]);
  assert.equal(buttons(added).length, 0);
  assert.match(added[0].text.text, /Nothing needs you/);
  // A pick that was not Lines' own says what Lines had thought.
  const other = tickets("type", 2, ["bug", "enhancement"], "likely");
  const picked = draw([item("type", [other[0]!, { ...other[1]!, ...mine }])]);
  assert.match(picked[1].text.text, /^You put \*enhancement\* on #2 on GitHub\. Lines had thought bug\./);
  const undone = draw([item("type", tickets("type", 2, ["bug"], "likely", { ...mine, state: "undone", undoneBy: "x", undoneAt: "2026-12-10T00:00:00.000Z" }))]);
  assert.equal(undone[1].text.text, "You took *bug* off #2 on GitHub.");
  assert.equal(undone[1].accessory, undefined);
  const left = draw([item("type", tickets("type", 2, ["bug"]).map((t) => ({ ...t, state: "superseded" as const })))]);
  assert.equal(left[1].text.text, "You left the type of #2, A title, as it is. No label went on.");
  const untitled = draw([{ ...item("type", tickets("type", 2, ["bug"]).map((t) => ({ ...t, state: "superseded" as const }))), title: null }]);
  assert.equal(untitled[1].text.text, "You left the type of #2 as it is. No label went on.");
});

test("what Lines put on by itself says how sure, the line that let it, what it means, and Undo; an undo of it says the guard's count", () => {
  const filed = { state: "applied" as const, appliedBy: "lines:morning-brief", appliedAt: "2026-12-10T00:00:00.000Z", probability: 1, floor: false };
  const blocks = draw([{ ...item("type", tickets("type", 1, ["bug"], "sure", filed), "Export to CSV drops the last row"), subject: "made-up/sandbox#1", line: { call: 0.5, file: 0.91 } }]);
  assert.equal(blocks[1].text.text, "*Lines put these on by itself*");
  assert.equal(blocks[2].text.text, "Put *bug* on #1, Export to CSV drops the last row. 100% sure, and your signed line for type puts it on at 91% or more.\n_*bug*: Something is broken or behaves the wrong way._");
  assert.deepEqual([blocks[2].accessory.text.text, blocks[2].accessory.action_id], ["Take bug off #1", "lines:undo"]);
  const undone = draw([{ ...item("type", tickets("type", 1, ["bug"], "sure", { ...filed, state: "undone", undoneBy: "x", undoneAt: "2026-12-10T00:00:01.000Z" })), subject: "made-up/sandbox#1", undos: 1 }]);
  assert.equal(undone[1].text.text, "You took *bug* off #1 on GitHub. Lines counts it: 1 of type's last 20 taken back. At 3, type stops putting labels on by itself until you reopen it.");
});

test("a rule that adds no label never asks: what it found sits in the folded group", () => {
  const flag = (band: Ticket["band"]) => ({ ...item("has-proof", tickets("has-proof", 2, ["shows", "does-not-show"], band)), acts: false });
  const blocks = draw([flag("likely")]);
  assert.equal(buttons(blocks).length, 0);
  assert.match(words(blocks), /has proof\*: looks like \*shows\*\. #2/);
  assert.match(blocks[0].text.text, /Nothing needs you/);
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
