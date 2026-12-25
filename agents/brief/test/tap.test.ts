// A tap on the Brief, with the mock model, made-up issues, and a stand-in Slack in this process.
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, test } from "node:test";

import "./agent-imports.ts";
import { tempFolder } from "./temp.ts";
import { TicketStore, type BriefRecord } from "@eve-lines/lane";

const OWNER = "slack:T0LINES:U0NATE";
Object.assign(process.env, { LINES_SPIKE: "1", LINES_DECISION_MODEL: "mock", LINES_OWNER: OWNER, LINES_STORE_DIR: tempFolder("lines-tap-") });
delete process.env.GITHUB_API_BASE_URL;

const { briefBlocks } = await import("../agent/lib/brief.ts");
const { itemsOf, morningBrief } = await import("../agent/lib/morning.ts");
const { answerTap } = await import("../agent/lib/tap.ts");
const files = new TicketStore(process.env.LINES_STORE_DIR!);
const ticketStore = () => files;
const labeledCases = () => files.labeledCases();
const saveBrief = (brief: BriefRecord) => files.saveBrief(brief);

type Call = { operation: string; body: any };
let calls: Call[] = [];
let refuseBlocks = false;
const slack = {
  channelId: "C0BRIEFLINES",
  async request(operation: string, body: any) {
    calls.push({ operation, body });
    if (refuseBlocks && JSON.stringify(body.blocks ?? "").includes('"container"')) return { ok: false, error: "invalid_blocks" };
    return { ok: true };
  },
};
const tap = (actionId: string, value: string, principalId = OWNER) =>
  answerTap({ actionId, value, messageTs: "1.2", userId: principalId.split(":")[2]!, principalId, came: Date.now() }, slack);
const updated = () => calls.findLast((c) => c.operation === "chat.update")?.body.blocks as any[];
const told = () => calls.filter((c) => c.operation === "chat.postEphemeral").map((c) => c.body.text as string);
/** Every waiting card, by the decision it is on: what it says, and what it offers. */
const cards = (blocks: any[]) => new Map(blocks.filter((b) => b.type === "actions").map((b) => [b.block_id, JSON.stringify([blocks[blocks.indexOf(b) - 1], b])]));

// The store outlives a test, and an issue is asked once, so each test starts from a store of its own.
let before: any[];
beforeEach(async () => {
  for (const t of ticketStore().list()) ticketStore().put({ ...t, subject: `made-up/old#${1}` });
  rmSync(join(process.env.LINES_STORE_DIR!, "briefs.jsonl"), { force: true });
  // Every test makes a Brief of its own, and together they would reach the day's cap on asks.
  rmSync(join(process.env.LINES_STORE_DIR!, "calls.jsonl"), { force: true });
  calls = [];
  refuseBlocks = false;
  const brief = await morningBrief();
  saveBrief(brief);
  before = briefBlocks(brief.repo, await itemsOf(brief)).blocks;
  assert.ok(cards(before).size >= 6);
});
/** The first card's button that puts this label on its issue. */
const button = (pick: string) => before.filter((b) => b.type === "actions").map((b) => ({ block: b.block_id, ...b.elements.find((e: any) => e.text.text.startsWith(`Put ${pick} on #`)) })).find((e) => e.value)!;
/** The first card that leads with a pick, and its list of the rest. */
const leadCard = (rule: string) => before.find((b) => b.accessory?.placeholder?.text === `Another ${rule}` && before[before.indexOf(b) + 1].elements.length === 2);
const listed = (card: any, pick: string) => card.accessory.options.find((o: any) => o.text.text.startsWith(`${pick}: `));

test("a tap answers its own card, and every other card stays as it was", async () => {
  const add = button("enhancement");
  await tap(add.action_id, add.value);
  const was = cards(before);
  const now = cards(updated());
  assert.equal(now.size, was.size - 1);
  assert.equal(now.has(add.block), false);
  for (const [id, card] of now) assert.equal(card, was.get(id), id);
  assert.match(JSON.stringify(updated()), /You put \*enhancement\* on #2 on GitHub\./);
  assert.match(updated()[0].text.text, new RegExp(` ${was.size - 1} questions need you\\.`));
  assert.deepEqual(told(), [], "the card itself is the answer");
});

test("a tap that is refused leaves every card, and says why to the one who tapped", async () => {
  await tap("lines:apply:0", "tkt_000000000000000000000000");
  assert.deepEqual(told(), ["No such ticket."]);
  assert.equal(updated(), undefined);
  const add = button("enhancement");
  await tap(add.action_id, add.value);
  calls = [];
  await tap(add.action_id, add.value);
  assert.match(told()[0]!, /This ticket is applied/);
  assert.equal(cards(updated()).size, cards(before).size - 1, "the Brief is drawn as it stands");
});

test("two taps at once both show", async () => {
  const [a, b] = [button("enhancement"), button("p0")];
  await Promise.all([tap(a.action_id, a.value), tap(b.action_id, b.value)]);
  assert.equal(cards(updated()).size, cards(before).size - 2);
});

test("a press on a Brief that Lines has no record of is kept, and says so once; pressed again it says why not, and draws the card once the Brief is kept", async () => {
  const briefs = join(process.env.LINES_STORE_DIR!, "briefs.jsonl");
  const [kept] = files.briefs();
  rmSync(briefs);
  const NO_RECORD = "Your press was kept. Lines has no record of this Brief, so its card stays as it is.";
  const state = (id: string) => ticketStore().get(id)!.state;
  const press = async (action: string, value: string) => ((calls = []), await tap(action, value), told());

  const add = button("enhancement");
  assert.deepEqual(await press(add.action_id, add.value), [NO_RECORD]);
  assert.deepEqual([state(add.value), updated()], ["applied", undefined]);
  assert.deepEqual(await press(add.action_id, add.value), ["This ticket is applied."], "nothing is done twice");
  const other = ticketStore().list().find((t) => t.decisionId === ticketStore().get(add.value)!.decisionId && t.id !== add.value)!;
  assert.deepEqual(await press("lines:apply:1", other.id), ["This ticket is superseded."]);
  // The other two kinds of press.
  assert.deepEqual(await press("lines:undo", add.value), [NO_RECORD]);
  assert.equal(state(add.value), "undone");
  const none = `none:${[...cards(before).keys()].find((id) => id !== add.block)!.replace("lines:", "")}`;
  assert.deepEqual(await press("lines:pick", none), [NO_RECORD]);
  assert.deepEqual(await press("lines:pick", none), ["This card is already answered."]);
  assert.equal(updated(), undefined);

  // The Brief was still being kept.
  saveBrief(kept!);
  assert.deepEqual(await press("lines:pick", none), ["This card is already answered."]);
  assert.equal(cards(updated()).size, cards(before).size - 2);
});

test("someone else's tap does nothing, whatever it taps, and says why", async () => {
  const add = button("enhancement");
  const was = JSON.stringify(ticketStore().list());
  for (const [action, value] of [[add.action_id, add.value], ["lines:pick", add.value], ["lines:undo", add.value], ["lines:pick", `none:${add.block.slice(6)}`]]) {
    await tap(action, value, "slack:T0LINES:U0OTHER");
  }
  assert.equal(JSON.stringify(ticketStore().list()), was);
  assert.equal(told().length, 4);
  for (const text of told()) assert.match(text, /Only the owner/);
  assert.equal(updated(), undefined);
});

test("Undo takes the label back and saves a case", async () => {
  const add = button("enhancement");
  await tap(add.action_id, add.value);
  const undo = updated().find((b) => b.accessory?.action_id === "lines:undo" && b.text.text.includes("#2"));
  await tap("lines:undo", undo.accessory.value);
  const ticket = ticketStore().get(add.value)!;
  assert.deepEqual([ticket.state, ticket.undoneBy], ["undone", OWNER]);
  assert.match(JSON.stringify(updated()), /You took \*enhancement\* off #2 on GitHub\./);
  const saved = labeledCases().at(-1)!;
  assert.deepEqual([saved.how, saved.rule, saved.subject, saved.label, saved.not], ["undo", "type", "made-up/sandbox#2", null, "enhancement"]);
  const count = labeledCases().length;
  calls = [];
  await tap("lines:undo", undo.accessory.value);
  assert.match(told()[0]!, /This ticket is undone/);
  assert.equal(labeledCases().length, count, "a second Undo saves nothing more");
});

test("another option in the list is added, and saved as a case: what was wrong, and what is right", async () => {
  const card = leadCard("type");
  const pick = listed(card, "bug");
  await tap("lines:pick", pick.value);
  assert.equal(ticketStore().get(pick.value)?.state, "applied");
  const saved = labeledCases().at(-1)!;
  assert.deepEqual([saved.how, saved.label, saved.not], ["not-this", "bug", "enhancement"]);
});

test("Leave it as it is adds nothing, closes the card, and saves a case", async () => {
  const card = leadCard("type");
  const leave = before[before.indexOf(card) + 1].elements.at(-1);
  assert.deepEqual([leave.text.text, leave.action_id], ["Leave #2 as it is", "lines:pick"]);
  const none = leave.value;
  const count = labeledCases().length;
  await tap("lines:pick", none);
  assert.match(JSON.stringify(updated()), /You left the type of #2(, [^"]+,)? as it is\. No label went on\./);
  assert.deepEqual([labeledCases().at(-1)!.label, labeledCases().at(-1)!.not], [null, "enhancement"]);
  await tap("lines:pick", none);
  assert.equal(labeledCases().length, count + 1, "a second tap saves nothing more");
});

test("a pick from a card that asked is saved as a case, the options past three included", async () => {
  const area = before.find((b) => b.accessory?.options?.some((o: any) => o.text.text.startsWith("another-area: ")));
  const pick = listed(area, "another-area");
  await tap("lines:pick", pick.value);
  const saved = labeledCases().at(-1)!;
  assert.deepEqual([saved.how, saved.rule, saved.label, saved.not], ["short-list", "area", "another-area", null]);
});

test("a plain yes to a card's own pick saves no case", async () => {
  const count = labeledCases().length;
  const add = button("enhancement");
  await tap(add.action_id, add.value);
  assert.equal(labeledCases().length, count);
});

test("no case holds an issue's words", () => {
  const kept = JSON.stringify(labeledCases()).toLowerCase();
  for (const word of ["dark theme", "crash", "reads oddly"]) assert.ok(!kept.includes(word), word);
});

test("a Slack that refuses the folding block still gets its Brief", async () => {
  refuseBlocks = true;
  const add = button("enhancement");
  await tap(add.action_id, add.value);
  assert.ok(!JSON.stringify(updated()).includes('"container"'));
  assert.match(JSON.stringify(updated()), /Needs nothing from you/);
});
