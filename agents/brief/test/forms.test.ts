// Flags and Rates in the Brief, by Nate's order of Dec 18, Phase H: the cards, a sure no, each side by itself, and the label a
// pick puts on. Made-up rules, the mock model, a stand-in GitHub, and a stand-in Slack in this process.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, test } from "node:test";

import "./agent-imports.ts";

const SANDBOX = "made-up/sandbox";
const OWNER = "slack:T0LINES:U0NATE";
type Made = { number: number; title: string; body: string; labels: { name: string }[] };
let issues: Made[] = [];
let wrote: string[] = [];
const github = createServer(async (req, res) => {
  const path = new URL(req.url!, "http://x").pathname;
  let raw = "";
  for await (const chunk of req) raw += chunk;
  if (req.method !== "GET") wrote.push(`${req.method} ${path.replace(/^.*\/issues\/\d+/, "")} ${raw}`.trim());
  res.setHeader("content-type", "application/json");
  const at = /\/issues\/(\d+)(\/labels)?/.exec(path);
  if (at === null) return void res.end(JSON.stringify(issues));
  const issue = issues.find((i) => i.number === Number(at[1]));
  if (issue !== undefined && req.method === "POST") issue.labels.push(...(JSON.parse(raw).labels as string[]).map((name) => ({ name })));
  if (issue !== undefined && req.method === "DELETE") issue.labels = issue.labels.filter((l) => l.name !== path.split("/").at(-1));
  res.end(JSON.stringify(at[2] ? (issue?.labels ?? []) : (issue ?? {})));
});
await new Promise<void>((done) => github.listen(0, "127.0.0.1", done));
const dir = mkdtempSync(join(tmpdir(), "lines-forms-"));
after(() => {
  github.close();
  rmSync(dir, { recursive: true, force: true });
});
Object.assign(process.env, { LINES_REPO: SANDBOX, LINES_SPIKE: "1", LINES_DECISION_MODEL: "mock", LINES_OWNER: OWNER, LINES_STORE_DIR: dir, GITHUB_API_BASE_URL: `http://127.0.0.1:${(github.address() as AddressInfo).port}` });

const { isSureNo, newDecisionId, newTicketId, optionList, TicketStore } = await import("@eve-lines/lane");
type Ticket = import("@eve-lines/lane").Ticket;
type Job = import("@eve-lines/lane").Job;
const { briefBlocks, briefCounts } = await import("../agent/lib/brief.ts");
type BriefItem = import("../agent/lib/brief.ts").BriefItem;
const { allJobs, askingFor, jobs } = await import("../agent/lib/lane.ts");
const { shutRules } = await import("../agent/lib/act.ts");
const { briefToday } = await import("../agent/lib/brief-today.ts");
const { itemsOf, morningBrief } = await import("../agent/lib/morning.ts");
const { answerTap } = await import("../agent/lib/tap.ts");
const apply = (await import("../agent/tools/apply.ts")).default as any;
const store = new TicketStore(dir);

let next = 0;
const issue = (title: string, ...labels: string[]): Made => ({ number: (next += 1), title, body: "Words.", labels: labels.map((name) => ({ name })) });
/** One Brief, as if Slack took it, and how it is drawn. */
async function brief() {
  const record = await morningBrief();
  store.saveBrief(record);
  const items = await itemsOf(record);
  return { record, items, blocks: briefBlocks(record.repo, items, { waiting: record.waiting }).blocks as any[] };
}
async function tap(actionId: string, value: string) {
  let blocks: any[] = [];
  const said: string[] = [];
  await answerTap({ actionId, value, messageTs: "1.2", userId: "U0NATE", principalId: OWNER }, { channelId: "C0", request: async (op, body: any) => (op === "chat.update" ? (blocks = body.blocks) : said.push(body.text), { ok: true }) });
  return { blocks, said };
}
const job = (id: string) => allJobs.find((j) => j.id === id)!;
/** The card whose words begin so, and its buttons. */
const cardOf = (blocks: any[], start: string) => {
  const at = blocks.findIndex((b) => b.text?.text.startsWith(start));
  return { text: blocks[at]?.text.text as string, buttons: (blocks[at + 1]?.type === "actions" ? blocks[at + 1].elements : []) as any[], block: blocks[at] };
};
beforeEach(() => {
  wrote = [];
});

/** A card's tickets, led by the first pick, as the lane makes them. */
function tickets(of: Pick<Job, "id" | "form">, picks: readonly (readonly [string, number | null])[], more: Partial<Ticket> = {}): Ticket[] {
  const decisionId = newDecisionId();
  return picks.map(([pick, probability], rank) => ({ id: newTicketId(), decisionId, rule: of.id, form: of.form as "flag" | "rate", subject: `${SANDBOX}#7`, pick, rank, probability, confidence: null, band: "likely", floor: false, undo: true, outsideEffect: false, modelId: "made-up/model-1", createdAt: "2026-12-18T00:00:00.000Z", state: "open", ...more }));
}
const item = (of: Job, list: Ticket[], more: Partial<BriefItem> = {}): BriefItem => ({ job: of, subject: `${SANDBOX}#7`, title: "A title", tickets: list, line: { yes: { call: 0.6, file: 0.9 }, no: { call: 0.6, file: 0.95 } }, ...more });
const draw = (items: BriefItem[], options = {}) => briefBlocks(SANDBOX, items, options).blocks as any[];
const texts = (buttons: any[]) => buttons.map((b) => b.text.text);

test("a Flag's card: the statement, then Yes and No, always in that order, the suggested one marked with its score, then Leave", () => {
  const flag = job("needs-docs");
  for (const [picks, yes, no] of [
    [[["yes", 0.81], ["no", 0.19]], "Yes, 81%: put needs-docs on #7", "No: put nothing on #7"],
    [[["no", 0.72], ["yes", 0.28]], "Yes: put needs-docs on #7", "No, 72%: put nothing on #7"],
  ] as const) {
    const all = tickets(flag, picks);
    const { text, buttons, block } = cardOf(draw([item(flag, all)]), "*Needs docs, #7*");
    assert.deepEqual(texts(buttons), [yes, no, "Leave #7 as it is"]);
    assert.deepEqual(buttons.map((b) => b.style), [picks[0][0] === "yes" ? "primary" : undefined, picks[0][0] === "no" ? "primary" : undefined, undefined]);
    assert.deepEqual(buttons.slice(0, 2).map((b) => b.value), ["yes", "no"].map((pick) => all.find((t) => t.pick === pick)!.id), "each button holds its own answer's ticket");
    const lines = text.split("\n");
    assert.equal(lines[1], flag.instructions, "the statement first");
    assert.match(lines[2]!, /^Lines thinks /, "then what Lines thinks of it");
    assert.match(lines[3]!, /^\u2022 \*Yes\*/, "then the answers");
    assert.ok(text.includes(`*Yes*${picks[0][0] === "yes" ? ", 81%" : ""}: ${flag.options["yes"]}\n\u2022 *No*${picks[0][0] === "no" ? ", 72%" : ""}: ${flag.options["no"]}`), text);
    assert.equal(block.accessory, undefined, "no list: both answers are on the card");
  }
  // Unsure: it suggests neither, and still says what it thinks.
  const { text, buttons } = cardOf(draw([item(flag, tickets(flag, [["yes", 0.55], ["no", 0.45]], { band: "unsure" }))]), "*Needs docs");
  assert.deepEqual(texts(buttons), ["Yes: put needs-docs on #7", "No: put nothing on #7", "Leave #7 as it is"]);
  assert.ok(buttons.every((b) => b.style === undefined));
  assert.match(text, /Lines thinks \*yes\*, 55% sure\. Your signed line for a yes on needs docs puts a label on by itself only at 90% sure or more, so it asks you\./);
});

test("a Rate's card: every level, lowest first, whatever Lines ranked first and whatever the levels are called", () => {
  for (const id of ["effort", "severity"]) {
    const rate = job(id);
    const levels = optionList(rate).map((o) => o.id);
    const all = tickets(rate, [[levels[1]!, 0.7], [levels[2]!, 0.2], [levels[0]!, 0.1]]);
    const { text, buttons } = cardOf(draw([item(rate, all, { line: { call: 0.6, file: 0.9 } })]), `*${id[0]!.toUpperCase()}${id.slice(1)} of #7*`);
    assert.deepEqual(texts(buttons), [`Put ${levels[0]} on #7`, `Put ${levels[1]} on #7, 70%`, `Put ${levels[2]} on #7`, "Leave #7 as it is"]);
    assert.deepEqual(buttons.map((b) => b.style), [undefined, "primary", undefined, undefined]);
    const at = levels.map((level) => text.indexOf(`\u2022 *${level}*`));
    assert.deepEqual(at, at.toSorted((a, b) => a - b));
    assert.equal(text.split("\n")[1], rate.instructions);
    assert.ok(text.includes(`\nLowest first:\n\u2022 *${levels[0]}*`) && text.includes(`*${levels[1]}*, 70%: `));
  }
  assert.deepEqual(optionList(job("severity")).map((o) => o.id), ["3", "2", "1"], "names a record would put in number order");
});

test("a Rate of seven levels, with long words and names, fits Slack's limits with every level and the foot whole", () => {
  const list = Array.from({ length: 7 }, (_, i) => ({ id: `${String(7 - i)}-${"long-name-".repeat(8)}end`, sentence: `Level ${i} & <${"words ".repeat(200)}` }));
  const rate: Job = { id: "seven-levels", form: "rate", instructions: "How far does it go?", list, options: Object.fromEntries(list.map((o) => [o.id, o.sentence])), undo: true, outsideEffect: false, floor: "ask", askOnly: [] };
  const blocks = draw([item(rate, tickets(rate, list.map((o, i) => [o.id, i === 0 ? 0.64 : 0.06] as const)), { line: { call: 0.6, file: 0.9 }, title: "T & <".repeat(50) })]);
  const { text, buttons } = cardOf(blocks, "*Seven levels of #7*");
  assert.ok(text.length <= 3000, String(text.length));
  assert.ok(text.endsWith("Undo takes it off._"), "the foot is whole");
  for (const o of list) assert.ok(text.includes(`\u2022 *${o.id}*`), o.id);
  assert.doesNotMatch(text.replace(/&(?:amp|lt|gt);/g, ""), /[&<>]/, "no half of an escape");
  assert.equal(buttons.length, 8);
  assert.ok(buttons.length <= 25 && new Set(buttons.map((b) => b.action_id)).size === 8, "Slack takes 25, each with its own name");
  for (const b of buttons) assert.ok(b.text.text.length <= 75 && /#7/.test(b.text.text), b.text.text);
  assert.match(buttons[0].text.text, /^Put 7-.*\u2026 on #7, 64%$/, "a long name is cut, and never the issue or the score");
  const five = Array.from({ length: 5 }, (_, i) => item(rate, tickets(rate, list.map((o) => [o.id, null] as const)), { subject: `${SANDBOX}#${i + 1}` }));
  assert.ok(draw(five).length <= 50);
});

test("each side of a Flag is held to its own line, and a side with none signed says so, and what to do", () => {
  const flag = job("needs-docs");
  const said = (picks: readonly (readonly [string, number])[], line: BriefItem["line"], more: Partial<Ticket> = {}, rest: Partial<BriefItem> = {}) => cardOf(draw([item(flag, tickets(flag, picks, more), { line, ...rest })]), "*Needs docs").text.split("\n")[2]!;
  const yes = { call: 0.6, file: 0.9 };
  const NO = [["no", 0.97], ["yes", 0.03]] as const;
  const YES = [["yes", 0.8], ["no", 0.2]] as const;
  assert.equal(said(NO, { yes, no: null }, { band: "unsure" }), "Lines thinks *no*, 97% sure. You have signed no line for a *no* on needs docs, so it asks you. You can sign one on the Rules page.");
  assert.equal(said(YES, { yes: null, no: yes }, { band: "unsure" }), "Lines thinks *yes*, 80% sure. You have signed no line for a *yes* on needs docs, so it asks you. You can sign one on the Rules page.");
  assert.equal(said([["no", 0.7], ["yes", 0.3]], { yes: null, no: { call: 0.6, file: 0.95 } }), "Lines thinks *no*, 70% sure. Your signed line for a no on needs docs settles it without you only at 95% sure or more, so it asks you.");
  assert.equal(said([["no", 0.7], ["yes", 0.3]], { yes: null, no: { call: 0.6, file: null } }), "Lines thinks *no*, 70% sure. Your signed line for a no on needs docs always asks you.");
  assert.equal(said(YES, null, { floor: true, band: "unsure", probability: null }), "No line is signed for needs docs, so Lines asks you about every issue.");
  // The undo guard shut the yes side: a no does not say it was.
  assert.match(said([["yes", 0.95], ["no", 0.05]], { yes, no: yes }, {}, { shut: true }), /needs docs stopped putting labels on by itself after 3 of its last 20 were taken back/);
  assert.doesNotMatch(said([["no", 0.7], ["yes", 0.3]], { yes, no: yes }, {}, { shut: true }), /stopped/);
  // An answer the owner set to always ask says that, and not that its score was too low.
  assert.equal(said([["yes", 0.95], ["no", 0.05]], { yes, no: yes }, {}, { job: { ...flag, askOnly: ["yes"] } }), "Lines thinks *yes*, 95% sure. You set *yes* to always ask, so it asks you.");
});

test("a sure yes puts on the label named after the rule, never one called yes, and Undo takes that one off", async () => {
  issues = [issue("The docs are wrong")];
  const { blocks, record } = await brief();
  assert.deepEqual(issues[0]!.labels.map((l) => l.name), ["needs-docs"]);
  const filed = blocks.find((b) => b.text?.text.startsWith("Put *needs-docs* on #"));
  assert.match(filed.text.text, /95% sure, and your signed line for a yes on needs docs puts it on at 85% or more\.\n_\*yes\*: /);
  assert.equal(filed.accessory.text.text, `Take needs-docs off #${issues[0]!.number}`);
  assert.equal((await briefToday(async () => store)).items.find((i) => i.rule === "needs-docs" && i.subject === record.cards[0]!.subject)?.pick, "needs-docs");
  const after = await tap("lines:undo", filed.accessory.value);
  assert.ok(JSON.stringify(after.blocks).includes(`You took *needs-docs* off #${issues[0]!.number} on GitHub.`));
  assert.deepEqual(wrote, ['POST /labels {"labels":["needs-docs"]}', "DELETE /labels/needs-docs"]);
});

// The five faults a sure no had with the code of before, each by itself.
test("a sure no: 1, puts on no label; 2, opens no card, and sits in the folded group with its issue", async () => {
  issues = [issue("A crash"), issue("Another crash")];
  const { blocks, items, record } = await brief();
  assert.ok(wrote.every((w) => w.includes('"bug"')), wrote.join());
  assert.ok(issues.every((i) => i.labels.every((l) => l.name !== "no" && l.name !== "needs-docs")));
  assert.equal(cardOf(blocks, "*Needs docs").block, undefined);
  const group = JSON.stringify(blocks.filter((b) => b.type === "container"));
  assert.ok(group.includes(`*needs docs*: a sure no, so nothing went on and no one is asked. #${issues[0]!.number}, #${issues[1]!.number}`), group);
  const counts = briefCounts(items, record.waiting);
  assert.equal(counts.sureNo, 2, "and the run counts it");
  assert.equal(counts.asking, blocks.filter((b) => b.type === "actions").length);
  assert.match(blocks[0].text.text, new RegExp(` ${counts.asking} questions need you\\.`));
});

test("a sure no: 3, its card keeps the decision, so no later Brief asks again or pays again", async () => {
  issues = [issue("A crash")];
  const { record } = await brief();
  assert.notEqual(record.cards.find((c) => c.rule === "needs-docs")!.decisionId, null);
  const calls = store.calls().length;
  assert.deepEqual((await brief()).record.cards, []);
  assert.equal(store.calls().length, calls, "no model was asked again");
});

test("a sure no: 4, is counted as neither filed, asked, nor waiting, by the page and the chat", async () => {
  const { linesState } = await import("../agent/lib/chat-state.ts");
  issues = [issue("A crash")];
  const { record } = await brief();
  const today = await briefToday(async () => store);
  assert.deepEqual([today.at, today.sureNo, today.filed, today.asked], [record.at, 1, 1, 3]);
  assert.ok(today.items.every((i) => i.rule !== "needs-docs"));
  const state = (await linesState({ rules: async () => [], races: async () => [], store: async () => store })) as any;
  assert.equal(state.theBrief.last.cards.find((c: any) => c.rule === "needs-docs").is, "a sure no, so no one was asked");
});

test("a sure no: 5, is never filed from the chat by itself, and never counts among the undo guard's filings", async () => {
  issues = [issue("A crash")];
  const { record } = await brief();
  const { decisionId } = record.cards.find((c) => c.rule === "needs-docs")!;
  const no = store.list().find((t) => t.decisionId === decisionId && isSureNo(t))!;
  wrote = [];
  assert.equal(await apply.approval.request({ toolInput: { ticketId: no.id } }), "user-approval");
  assert.equal(apply.approval.prompt({ input: { ticketId: no.id } }), `Say no to needs-docs for ${no.subject}? No label goes on.`);
  await assert.rejects(apply.execute({ ticketId: no.id }, {}), /needs a person's yes/);
  assert.deepEqual([store.get(no.id)!.state, wrote], ["open", []]);
  assert.ok(!store.list().some((t) => t.form === "flag" && t.pick === "no" && t.appliedBy?.startsWith("lines:")));
});

test("a person's No puts nothing on GitHub, and neither does its Undo", async () => {
  issues = [issue("Schedules guide")];
  const n = issues[0]!.number;
  const { buttons } = cardOf((await brief()).blocks, "*Needs docs");
  const no = buttons.find((b) => b.text.text.startsWith("No"));
  const { blocks } = await tap(no.action_id, no.value);
  const said = blocks.find((b) => b.text?.text.startsWith("You said *no*"));
  assert.ok(said.text.text.startsWith(`You said *no* to needs docs for #${n}, Schedules guide. No label went on. Lines had thought yes.`), said.text.text);
  assert.equal(said.accessory.text.text, `Take back your no on #${n}`);
  assert.deepEqual([store.labeledCases().at(-1)!.rule, store.labeledCases().at(-1)!.label], ["needs-docs", "no"]);
  const undone = await tap("lines:undo", said.accessory.value);
  assert.ok(JSON.stringify(undone.blocks).includes(`You took back your no to needs docs for #${n}.`));
  assert.deepEqual(wrote, []);
  // And the spike's own record of what it would do holds none of it.
  assert.ok(!readFileSync(join(dir, "effects.jsonl"), "utf8").includes('"label":"no"'));
});

test("a Yes by a person, and a level, put on their own label, and the chat names it", async () => {
  issues = [issue("Schedules guide")];
  const { blocks } = await brief();
  const yes = cardOf(blocks, "*Needs docs").buttons[0];
  await apply.approval.request({ toolInput: { ticketId: yes.value } });
  assert.equal(apply.approval.prompt({ input: { ticketId: yes.value } }), `Add "needs-docs" to ${SANDBOX}#${issues[0]!.number}?`);
  await tap(yes.action_id, yes.value);
  const top = cardOf(blocks, "*Effort of").buttons[2];
  assert.ok(top.text.text.startsWith("Put large on"));
  await tap(top.action_id, top.value);
  assert.deepEqual(wrote, ['POST /labels {"labels":["needs-docs"]}', 'POST /labels {"labels":["large"]}']);
});

test("an issue already labeled for a Flag is one that carries the rule's own name, not a label called yes or no", async () => {
  issues = [issue("Schedules guide", "needs-docs"), issue("Schedules guide", "yes", "no"), issue("Schedules guide", "medium")];
  const { record } = await brief();
  const labeled = (rule: string) => record.cards.filter((c) => c.rule === rule && c.labeled).map((c) => c.subject);
  assert.deepEqual(labeled("needs-docs"), [`${SANDBOX}#${issues[0]!.number}`]);
  assert.deepEqual(labeled("effort"), [`${SANDBOX}#${issues[2]!.number}`]);
});

test("Leave it as it is on a Flag or a Rate says nothing of the answer: no label, and no case", async () => {
  issues = [issue("A theme")];
  const { blocks } = await brief();
  const count = store.labeledCases().length;
  for (const [start, says] of [["*Needs docs", "You left needs docs unanswered for #"], ["*Effort of", "You left the effort of #"]] as const) {
    const leave = cardOf(blocks, start).buttons.at(-1);
    assert.match(leave.text.text, /^Leave #\d+ as it is$/);
    const after = await tap(leave.action_id, leave.value);
    assert.ok(JSON.stringify(after.blocks).includes(says), says);
  }
  assert.equal(store.labeledCases().length, count);
  assert.deepEqual(wrote, []);
});

test("at the third undo a Flag's yes side stops filing, and its sure no still asks no one", async () => {
  const filings = store.list().filter((t) => t.rule === "needs-docs" && t.appliedBy?.startsWith("lines:"));
  assert.equal(filings.filter((t) => t.state === "undone").length, 1, "one was undone above");
  issues = [issue("The docs are wrong"), issue("More docs")];
  for (const b of (await brief()).blocks.filter((b) => b.accessory?.action_id === "lines:undo" && b.text.text.startsWith("Put *needs-docs*"))) await tap("lines:undo", b.accessory.value);
  const shut = shutRules(store.list());
  assert.ok(shut.has("needs-docs"));
  const { line } = await askingFor(job("needs-docs"), shut);
  assert.ok(line !== null && "yes" in line);
  assert.deepEqual([line.yes!.file, line.no!.file], [null, 0.85]);
  wrote = [];
  issues = [issue("The docs again"), issue("A crash")];
  const { blocks } = await brief();
  assert.match(cardOf(blocks, "*Needs docs").text, /Lines thinks \*yes\*, 95% sure\. needs docs stopped putting labels on by itself/);
  assert.ok(wrote.every((w) => !w.includes("needs-docs")));
  assert.ok(JSON.stringify(blocks).includes(`a sure no, so nothing went on and no one is asked. #${issues[1]!.number}`));
});

test("the Brief and decide_issue ask the Brief's rules alone, and never one kept for when asked", async () => {
  const kept = allJobs.filter((j) => !jobs.includes(j)).map((j) => j.id);
  assert.deepEqual(kept, ["shows-secret", "severity"]);
  issues = [issue("Schedules guide")];
  const { record } = await brief();
  assert.deepEqual(record.cards.map((c) => c.rule), jobs.map((j) => j.id));
  const decide = (await import("../agent/tools/decide_issue.ts")).default as any;
  const { decisions } = await decide.execute({ subject: `${SANDBOX}#1`, title: "x", body: "y" }, {});
  assert.deepEqual(decisions.map((d: any) => d.rule), jobs.map((j) => j.id));
});

test("a rule moved out of the Brief since keeps its card whole, and one turned off since still answers", async () => {
  const at = `${SANDBOX}#7`;
  const moved = tickets(job("shows-secret"), [["yes", 0.8], ["no", 0.2]]);
  const gone = tickets({ id: "long-gone", form: "rate" }, [["b", 0.8], ["a", 0.2]]);
  store.put(...moved, ...gone);
  const items = await itemsOf({ at: "2026-12-18T00:00:00.000Z", repo: SANDBOX, waiting: 0, cards: [{ rule: "shows-secret", subject: at, decisionId: moved[0]!.decisionId }, { rule: "long-gone", subject: at, decisionId: gone[0]!.decisionId }] });
  assert.equal(items[0]!.job.instructions, job("shows-secret").instructions);
  const blocks = draw(items.map((i) => ({ ...i, acts: true })));
  assert.deepEqual(texts(cardOf(blocks, "*Long gone of #7*").buttons), ["Put b on #7, 80%", "Put a on #7", "Leave #7 as it is"]);
});
