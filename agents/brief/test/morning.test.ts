// The morning's work, on a stand-in GitHub in this process: what it reads, asks, files, and leaves alone.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, beforeEach, test } from "node:test";

import "./agent-imports.ts";
import { tempFolder } from "./temp.ts";
import type { FlagLines, Line } from "@eve-lines/lane";

const SANDBOX = "made-up/sandbox";
type Made = { number: number; title: string; body: string | null; labels: { name: string }[]; pull_request?: object };
let issues: Made[] = [];
let asked: string[] = [];
let broken = false;
const github = createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  asked.push(`${req.method} ${req.url}`);
  res.setHeader("content-type", "application/json");
  const url = new URL(req.url!, "http://x");
  const at = /\/issues\/(\d+)(\/labels(?:\/(.+))?)?$/.exec(url.pathname);
  const issue = issues.find((i) => i.number === Number(at?.[1]));
  if (broken) return void res.writeHead(503).end("{}");
  if (!at) {
    const page = Number(url.searchParams.get("page"));
    return void res.end(JSON.stringify(issues.slice((page - 1) * 100, page * 100)));
  }
  if (issue === undefined) return void res.writeHead(404).end("{}");
  if (req.method === "POST") issue.labels.push(...(JSON.parse(raw).labels as string[]).map((name) => ({ name })));
  if (req.method === "DELETE") issue.labels = issue.labels.filter((l) => l.name !== at[3]);
  res.end(JSON.stringify(at[2] ? issue.labels : issue));
});
await new Promise<void>((r) => github.listen(0, "127.0.0.1", r));
after(() => github.close());

Object.assign(process.env, {
  LINES_REPO: SANDBOX, LINES_ZONE: "America/Chicago", LINES_SPIKE: "1", LINES_DECISION_MODEL: "mock", LINES_OWNER: "slack:T0LINES:U0NATE", LINES_STORE_DIR: tempFolder("lines-morning-"),
  GITHUB_API_BASE_URL: `http://127.0.0.1:${(github.address() as AddressInfo).port}`,
});
const { briefBlocks, issuesThatFit } = await import("../agent/lib/brief.ts");
const { DAY_CAP, underCap, askedOn, dayOf, dayStarts } = await import("../agent/lib/cap.ts");
const { jobs } = await import("../agent/lib/lane.ts");
const { itemsOf, morningBrief: ask } = await import("../agent/lib/morning.ts");
const { newTicketId, TicketStore } = await import("@eve-lines/lane");
const files = new TicketStore(process.env.LINES_STORE_DIR!);
const ticketStore = () => files;
/** One Brief, as if Slack took it. */
const morningBrief = async () => {
  const brief = await ask();
  files.saveBrief(brief);
  return brief;
};
const { answerTap } = await import("../agent/lib/tap.ts");
const { addsLabel } = await import("../agent/lib/lane.ts");
const { labelIssue } = await import("../agent/lib/label.ts");
const apply = (await import("../agent/tools/apply.ts")).default as any;

const ASKS = jobs.filter((job) => job.floor === "ask");
let next = 0;
const issue = (title: string, more: Partial<Made> = {}): Made => ({ number: (next += 1), title, body: "Words.", labels: [], ...more });
const labels = (made: Made) => made.labels.map((l) => l.name);
const draw = async (brief: Awaited<ReturnType<typeof morningBrief>>) => briefBlocks(brief.repo, await itemsOf(brief), { waiting: brief.waiting }).blocks as any[];
const buttons = (blocks: any[]) => blocks.filter((b) => b.type === "actions");
beforeEach(() => {
  asked = [];
  broken = false;
  process.env.LINES_DECISION_MODEL = "mock";
});

test("it reads its repo's open issues, oldest first, and leaves pull requests out", async () => {
  issues = [issue("Schedules guide"), issue("A change", { pull_request: {} })];
  const brief = await morningBrief();
  assert.equal(asked[0], `GET /repos/${SANDBOX}/issues?state=open&sort=created&direction=asc&per_page=100&page=1`);
  assert.deepEqual([...new Set(brief.cards.map((c) => c.subject))], [`${SANDBOX}#${issues[0]!.number}`]);
  assert.match(JSON.stringify(await draw(brief)), /Schedules guide/);
});

test("an issue is asked once, and one a person labeled is not asked for that rule", async () => {
  issues = [issue("Schedules guide"), issue("Another guide", { labels: [{ name: "bug" }] })];
  const brief = await morningBrief();
  const second = brief.cards.filter((c) => c.subject.endsWith(`#${issues[1]!.number}`));
  assert.deepEqual(second.filter((c) => c.labeled).map((c) => c.rule), ["type"]);
  assert.match(JSON.stringify(await draw(brief)), /already labeled/);
  assert.deepEqual((await morningBrief()).cards, [], "the next morning asks nothing again");
});

test("cards come in the order of the Brief's list, whatever that is", async () => {
  issues = [issue("Schedules guide")];
  const brief = await morningBrief();
  assert.deepEqual(brief.cards.map((c) => c.rule), jobs.map((job) => job.id));
  // The rules run in the list's own order, and nothing sets another.
  for (const file of ["lib/jobs.ts", "lib/morning.ts"]) assert.doesNotMatch(readFileSync(new URL(`../agent/${file}`, import.meta.url), "utf8"), /jobs[^;\n]*\.(sort|toSorted|reverse|toReversed)\(/, file);
});

test("a Brief takes the issues that fit, and says how many wait", async () => {
  issues = Array.from({ length: 12 }, (_, i) => issue(`Schedules guide ${i}`));
  const fit = issuesThatFit(ASKS.length);
  const brief = await morningBrief();
  assert.equal(brief.waiting, 12 - fit);
  const blocks = await draw(brief);
  assert.ok(blocks.length <= 50);
  assert.match(JSON.stringify(blocks), new RegExp(`${12 - fit} more issues wait`));
  const took = new Set<string>(brief.cards.map((c) => c.subject));
  for (let more = 12 - fit; more > 0; more -= fit) {
    const next = new Set((await morningBrief()).cards.map((c) => c.subject));
    assert.equal(next.size, Math.min(fit, more), "the next Briefs take the rest");
    for (const subject of next) assert.ok(!took.has(subject) && took.add(subject));
  }
});

test("what is sure is filed on the issue, and Undo takes it back", async () => {
  // The mock answers "crash" as sure, on a made-up line signed test-fixture.
  issues = [issue("A crash")];
  const [made] = issues as [Made];
  const brief = await morningBrief();
  assert.ok(labels(made).includes("bug"));
  const filed = (await draw(brief)).find((b) => b.accessory?.action_id === "lines:undo");
  await answerTap({ actionId: "lines:undo", value: filed.accessory.value, messageTs: "1.2", userId: "U0NATE", principalId: "slack:T0LINES:U0NATE", came: Date.now() }, { channelId: "C0", request: async () => ({ ok: true }) });
  assert.ok(!labels(made).includes("bug"));
  assert.equal(asked.at(-1)?.startsWith("GET"), true);
  assert.ok(asked.includes(`DELETE /repos/${SANDBOX}/issues/${made.number}/labels/bug`));
});

test("a GitHub that does not answer changes nothing, and the one who tapped is told", async () => {
  issues = [issue("A theme")];
  const blocks = await draw(await morningBrief());
  const add = buttons(blocks).flatMap((b) => b.elements).find((e: any) => e.text.text.startsWith("Put enhancement on #"));
  broken = true;
  const said: any[] = [];
  await answerTap({ actionId: "lines:apply:0", value: add.value, messageTs: "1.2", userId: "U0NATE", principalId: "slack:T0LINES:U0NATE", came: Date.now() }, { channelId: "C0", request: async (op, body) => (said.push([op, body]), { ok: true }) });
  assert.equal(ticketStore().get(add.value)?.state, "open", "the ticket still waits");
  assert.match(said.find(([op]) => op === "chat.postEphemeral")[1].text, /^That did not finish\. Tap again to finish it\.$/);
  // The card is still there to tap, though its title could not be read.
  assert.ok(JSON.stringify(said.find(([op]) => op === "chat.update")[1].blocks).includes(add.value));
});

test("a rule that is not a label never puts one on an issue", async () => {
  assert.deepEqual(jobs.map((job) => [job.id, addsLabel(job.id)]), [["type", true], ["priority", true], ["area", true], ["has-proof", false], ["needs-docs", true], ["effort", true]]);
  issues = [issue("Schedules guide")];
  await assert.rejects(labelIssue({ rule: "has-proof", subject: `${SANDBOX}#${issues[0]!.number}`, pick: "shows" } as any, "add-label"), /adds no label/);
  const brief = await morningBrief();
  assert.match(JSON.stringify(await draw(brief)), /has proof\*: adds nothing/);
  assert.deepEqual(labels(issues[0]!), []);
});

test("at the third undo a rule's file line shuts by itself, the Brief says so, and the next sure one asks", async () => {
  const undo = (value: string, said: any[]) => answerTap({ actionId: "lines:undo", value, messageTs: "1.2", userId: "U0NATE", principalId: "slack:T0LINES:U0NATE", came: Date.now() }, { channelId: "C0", request: async (op, body) => (said.push([op, body]), { ok: true }) });
  const last = (said: any[]) => JSON.stringify(said.findLast(([op]) => op === "chat.update")[1].blocks);
  // One was undone in a test above, so two more make three.
  const undone = ticketStore().list().filter((t) => t.state === "undone" && t.appliedBy?.startsWith("lines:")).length;
  assert.equal(undone, 1);
  issues = [issue("A crash"), issue("Another crash")];
  const filed = (await draw(await morningBrief())).filter((b) => b.accessory?.action_id === "lines:undo").map((b) => b.accessory.value);
  assert.equal(filed.length, 2);
  const said: any[] = [];
  await undo(filed[0], said);
  assert.doesNotMatch(last(said), /stopped filing/, "two leave it open");
  await undo(filed[1], said);
  assert.match(last(said), /\*type\* stopped filing by itself/, "the third shuts it, and says so at once");

  issues = [issue("A third crash")];
  const blocks = await draw(await morningBrief());
  assert.deepEqual(labels(issues[0]!), [], "nothing was filed");
  assert.match(JSON.stringify(blocks), /Lines thinks \*bug\*, \d+% sure\. type stopped putting labels on by itself after 3 of its last 20 were taken back, so it asks you\./, "it leads with its pick, and asks, and says why");

  // A ticket judged sure before the line shut asks too, if a chat applies it.
  const sure = { ...ticketStore().list().find((t) => t.state === "undone")!, id: newTicketId(), state: "open" as const };
  for (const key of ["appliedBy", "appliedAt", "undoneBy", "undoneAt"] as const) delete (sure as any)[key];
  ticketStore().put(sure);
  assert.equal(await apply.approval.request({ toolInput: { ticketId: sure.id } }), "user-approval");
  const other = { ...sure, id: newTicketId(), rule: "priority" };
  ticketStore().put(other);
  assert.equal(await apply.approval.request({ toolInput: { ticketId: other.id } }), "approved", "a rule whose line is open still files");
});

test("with the model off, every card asks, and nothing is filed", async () => {
  process.env.LINES_DECISION_MODEL = "off";
  // With the mock on, the first is sure and files, and the second is likely and leads with a call.
  issues = [issue("A crash"), issue("A theme")];
  const calls = ticketStore().calls().length;
  const brief = await morningBrief();
  const blocks = await draw(brief);
  assert.equal(buttons(blocks).length, 2 * ASKS.length);
  for (const b of buttons(blocks)) assert.match(blocks[blocks.indexOf(b) - 1].text.text, /^\*(Type of|Priority of|Area of|Needs docs,|Effort of) #\d+\*, [^\n]+\n(?:[^\n]+\n)?Lines has no answer from its model this time, so it asks you\./);
  assert.doesNotMatch(JSON.stringify(blocks), /Lines put these on by itself|Lines thinks/);
  assert.deepEqual(issues.map(labels), [[], []]);
  assert.ok(!asked.some((a) => !a.startsWith("GET")), "nothing was written");
  const tickets = ticketStore().list().filter((t) => brief.cards.some((c) => c.decisionId === t.decisionId));
  assert.ok(tickets.every((t) => t.floor && t.probability === null && t.state === "open"));
  assert.equal(ticketStore().calls().length, calls, "no model was asked");
});

test("past the day's cap, nothing more is asked, and the Brief says what waits", async () => {
  for (let i = 0; i < DAY_CAP.calls; i += 1) {
    ticketStore().logCall({ at: new Date().toISOString(), rule: "type", requestedModel: "m", answeredModel: "m", inputTokens: 1, outputTokens: 0, costUsd: 0, ms: 1, zeroDataRetention: true, outcome: "answered" });
  }
  issues = [issue("Schedules guide"), issue("Another guide")];
  const calls = ticketStore().calls().length;
  const brief = await morningBrief();
  assert.equal(ticketStore().calls().length, calls, "no model was asked");
  assert.deepEqual([brief.cards.length, brief.waiting], [0, 2]);
  assert.match(JSON.stringify(await draw(brief)), /2 more issues wait/);
});

test("the cap is 5 cents a day, by the admin's own day, with a count for calls whose cost never came back", () => {
  const call = (at: string, costUsd: number | null, outcome = "answered") => ({ at, costUsd, outcome }) as any;
  const now = new Date("2026-12-10T05:30:00Z"); // 11:30 p.m. on Dec 9, in Chicago.
  assert.equal(dayOf(now), "2026-12-09");
  assert.equal(underCap([call("2026-12-10T05:00:00Z", 0.05)], 1, now), false);
  assert.equal(underCap([call("2026-12-10T05:00:00Z", 0.049)], 1, now), true);
  assert.equal(underCap([call("2026-12-09T05:00:00Z", 0.05)], 1, now), true, "yesterday's spend does not count");
  assert.equal(underCap(Array.from({ length: DAY_CAP.calls }, () => call("2026-12-10T05:00:00Z", null)), 1, now), false);
  assert.deepEqual(askedOn([call("2026-12-10T05:00:00Z", null)], "2026-12-09"), { calls: 1, usd: 0, unpriced: 1 });
});

test("the cap reads the day's calls, and never every call ever made", () => {
  for (const file of ["lib/morning.ts", "tools/decide_issue.ts", "lib/try.ts"]) assert.doesNotMatch(readFileSync(new URL(`../agent/${file}`, import.meta.url), "utf8"), /\.calls\(\)/, file);
  // On the day the clocks go back, a day in Chicago is 25 hours, and all of it counts.
  const [first, last] = [new Date("2026-11-01T05:00:00Z"), new Date("2026-11-02T05:59:00Z")];
  assert.equal(dayOf(first), dayOf(last));
  assert.ok(dayStarts(last) <= first.toISOString());
});

test("the morning Brief is off until LINES_MORNING is 1, and runs at 8 in the admin's own zone", async () => {
  const schedule = readFileSync(new URL("../agent/schedules/morning-brief.ts", import.meta.url), "utf8");
  // It reads the settings first, as the setup page may have kept LINES_MORNING, Phase D; a Vercel variable that is set still wins.
  assert.match(schedule, /async run\(\) \{\s*(\/\/[^\n]*\n\s*)*const now = await settingsNow\(\);\s*const \{ env, read \} = now;\s*(\/\/[^\n]*\n\s*)*const why = whyNoMorning\(now\);\s*if \(why !== null\) \{\s*console\.log\(why\);\s*return;/);
  const { whyNoMorning } = await import("../agent/lib/outside.ts");
  const on = (env: Record<string, string>) => whyNoMorning({ env, read: true }, {}) === null;
  assert.deepEqual([{}, { LINES_MORNING: "" }, { LINES_MORNING: "0" }, { LINES_MORNING: "true" }, { LINES_MORNING: "1" }, { LINES_SPIKE: "1" }].map((env) => on(env as Record<string, string>)), [false, false, false, false, true, true]);
  assert.match(schedule, /cron: "0 8 \* \* 1-5",\s*timezone: zone\(\),/);
  const { zone } = await import("../agent/lib/where.ts");
  assert.deepEqual([zone({}), zone({ LINES_ZONE: "" }), zone({ LINES_ZONE: "Asia/Tokyo" })], ["UTC", "UTC", "Asia/Tokyo"]);
  assert.equal(dayOf(new Date("2026-12-10T20:00:00Z"), "Asia/Tokyo"), "2026-12-11", "the day the cap counts is that zone's too");
});

test("each rule is asked of the model its own signed line names, and one with no line is asked of none", async (t) => {
  const { askingFor, jobs } = await import("../agent/lib/lane.ts");
  const { spikeLine } = await import("../agent/lib/spike.ts");
  const before = { LINES_SPIKE: process.env.LINES_SPIKE, LINES_DECISION_MODEL: process.env.LINES_DECISION_MODEL };
  t.after(() => Object.assign(process.env, before));
  const [one, two, three] = jobs;
  const open = { open: new Map([[one!.id, spikeLine(one!, "maker-a/model-1") as Line], [two!.id, spikeLine(two!, "maker-b/model-2") as Line]]), flags: new Map() };
  const fileOf = (a: { line: Line | FlagLines | null } | undefined) => (a?.line as Line | null | undefined)?.file;
  delete process.env.LINES_SPIKE;
  // No name in a variable picks a model: the line is what was measured, and signed.
  for (const name of [undefined, "maker-c/model-3"]) {
    if (name === undefined) delete process.env.LINES_DECISION_MODEL;
    else process.env.LINES_DECISION_MODEL = name;
    const asked = await Promise.all([one, two].map((job) => askingFor(job!, new Set(), open)));
    assert.deepEqual(asked.map((a) => [a.model, a.line?.model, fileOf(a)]), [["maker-a/model-1", "maker-a/model-1", 0.85], ["maker-b/model-2", "maker-b/model-2", 0.85]]);
    assert.equal((await askingFor(three!, new Set(), open)).line, null);
  }
  assert.equal(fileOf(await askingFor(one!, new Set([one!.id]), open)), null, "and a shut rule files nothing");
});

test("a spike runs the made-up rules, and never a copy's own", async () => {
  const { allJobs, jobs } = await import("../agent/lib/lane.ts");
  const { madeUpBriefRules, madeUpRuleFiles } = await import("../agent/lib/made-up-rules.ts");
  const { jobFromRule } = await import("@eve-lines/lane");
  assert.deepEqual(allJobs, madeUpRuleFiles.map((rule) => jobFromRule(rule)));
  assert.deepEqual(jobs.map((job) => job.id), madeUpBriefRules, "and its Brief runs the ones in the Brief alone");
  assert.ok(allJobs.length > jobs.length);
});

test("no trace keeps content, and any eval's judge is the pinned decision model", async () => {
  const trace = readFileSync(new URL("../agent/instrumentation/otel.ts", import.meta.url), "utf8");
  assert.match(trace, /tracePolicy: \(\) => \(\{ emit: true, recordInputs: false, recordOutputs: false \}\)/);
  const { readdirSync, existsSync } = await import("node:fs");
  const evals = new URL("../evals/", import.meta.url);
  if (!existsSync(evals)) return;
  for (const file of readdirSync(evals, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts"))) {
    const text = readFileSync(new URL(file.replace(/\\/g, "/"), evals), "utf8");
    if (/judge/.test(text)) assert.match(text, /typesafe-ai\/jev-1\.14\.0/, file);
  }
});
