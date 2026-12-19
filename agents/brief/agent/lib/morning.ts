// The morning's work, with no generative model and no agent turn: read the issues, ask each rule, file what is sure,
// and draw the Brief.
import { apply, appMayApply, decide, labelsFor, optionList, type BriefCard, type BriefRecord, type CallLogEntry, type Job, type Ticket } from "@eve-lines/lane";

import { issuesThatFit, type BriefItem } from "./brief";
import { dayStarts, underCap } from "./cap";
import { repoIssues, type Issue, type Issues } from "./github";
import { shutRules, undosCounted } from "./act";
import { addsLabel, allJobs, askingFor, jobs, signedLineOf } from "./lane";
import { labelIssue } from "./label";
import { gitHubIsOpen } from "./outside";
import { watching } from "./refused";
import { spikeIssues, SPIKE_REPO } from "./spike";
import { theStore } from "./store";

/** Made-up issues, for a spike with no stand-in GitHub. */
const madeUp: Issues = {
  repo: SPIKE_REPO,
  open: async () => spikeIssues.map((issue) => ({ ...issue, labels: [] })),
  titles: async () => new Map(spikeIssues.map((issue) => [issue.subject, issue.title])),
};

export function issuesSource(): Issues {
  return process.env.LINES_SPIKE === "1" && !gitHubIsOpen() ? madeUp : repoIssues();
}

/** Whether a person already gave this issue a label the rule could put on: a Flag's is named after the rule. */
function isLabeled(issue: Issue, job: Job): boolean {
  if (!addsLabel(job.id)) return false;
  const could = labelsFor({ id: job.id, form: job.form, options: optionList(job) });
  return issue.labels.some((label) => could.includes(label));
}

/** Who files what is sure. */
const APP = "lines:morning-brief";

/**
 * Reads, asks, and files, and returns the Brief to post. Whoever posts it saves it. `seen` is handed each model call's
 * log entry, so the Brief can say a call the Gateway refused.
 */
export async function morningBrief(now = new Date(), seen: (entry: CallLogEntry) => void = () => {}): Promise<BriefRecord> {
  const store = watching(await theStore(), seen);
  const source = issuesSource();

  // New: no posted Brief has asked some rule about it, and no person has labeled it for that rule.
  const held = (await store.briefs()).flatMap((brief) => brief.cards).filter((card) => card.decisionId !== null);
  const asked = new Set(held.map((card) => `${card.rule} ${card.subject}`));
  const decisions = new Set(held.map((card) => card.decisionId));
  const toAsk = (issue: Issue) => jobs.filter((job) => addsLabel(job.id) && job.floor === "ask" && !asked.has(`${job.id} ${issue.subject}`) && !isLabeled(issue, job));
  const fresh = (await source.open()).filter((issue) => toAsk(issue).length > 0);
  const room = issuesThatFit(jobs.filter((job) => addsLabel(job.id)).length);

  // What a Brief that never reached Slack had filed: it is listed here, so it can still be undone.
  const tickets = await store.list();
  const shut = shutRules(tickets);
  const cards: BriefCard[] = tickets
    .filter((ticket) => ticket.state === "applied" && ticket.appliedBy === APP && !decisions.has(ticket.decisionId))
    .map(({ rule, subject, decisionId }) => ({ rule, subject, decisionId }));
  let taken = 0;
  for (const issue of fresh.slice(0, room)) {
    if (!underCap(await store.callsSince(dayStarts(now)), jobs.length, now)) break;
    taken += 1;
    // Each rule the Brief runs, asked alone, one call per rule, by Nate's answer on what-runs, in the list's own order.
    for (const job of jobs) {
      const { subject } = issue;
      if (isLabeled(issue, job)) {
        cards.push({ rule: job.id, subject, decisionId: null, labeled: true });
        continue;
      }
      if (asked.has(`${job.id} ${subject}`)) continue;
      const { model, line } = await askingFor(job, shut);
      // With no line open, a rule that adds nothing on its floor, or that has no label to ask for, has nothing to say.
      if (line === null && (job.floor === "skip" || !addsLabel(job.id))) {
        cards.push({ rule: job.id, subject, decisionId: null });
        continue;
      }
      const decision = await decide({ job, subject, state: { title: issue.title, body: issue.body }, model, line, store });
      const [top] = decision.tickets;
      // A Flag's sure no is never filed: there is nothing to do. Its card keeps the decision, so no later Brief asks or pays again.
      if (top !== undefined && addsLabel(job.id) && appMayApply(top)) {
        await apply(store, top.id, { kind: "app", id: APP }, (ticket) => labelIssue(ticket, "add-label"));
      }
      cards.push({ rule: job.id, subject, decisionId: top === undefined ? null : decision.decisionId });
    }
  }

  return { at: now.toISOString(), repo: source.repo, cards, waiting: fresh.length - taken };
}

/** A Brief's cards as they stand now: each card's tickets from the store, and each issue's title read fresh. */
export async function itemsOf(brief: BriefRecord): Promise<BriefItem[]> {
  const titles = await issuesSource().titles(brief.cards.map((card) => card.subject)).catch(() => new Map<string, string>());
  const byDecision = new Map<string, Ticket[]>();
  const tickets = await (await theStore()).list();
  for (const ticket of tickets) byDecision.set(ticket.decisionId, [...(byDecision.get(ticket.decisionId) ?? []), ticket]);
  const undos = undosCounted(tickets);
  const shut = shutRules(tickets);
  // Each rule's signed line, as it was signed: a card says the number it files at, and a shut one says so apart.
  const lines = new Map(allJobs.map((job) => [job.id, signedLineOf(job)] as const));
  return brief.cards.map((card) => ({
    // A rule that has left the Brief since keeps its card whole. One turned off since keeps it without its sentences.
    job: allJobs.find((job) => job.id === card.rule) ?? { id: card.rule, options: {}, floor: "ask" },
    subject: card.subject,
    title: titles.get(card.subject) ?? null,
    tickets: (card.decisionId === null ? [] : (byDecision.get(card.decisionId) ?? [])).toSorted((a, b) => a.rank - b.rank),
    labeled: card.labeled,
    acts: addsLabel(card.rule),
    line: lines.get(card.rule) ?? null,
    undos: undos.get(card.rule) ?? 0,
    shut: shut.has(card.rule),
  }));
}

/** The Brief's rules whose file line the undo guard has shut, as they stand now. */
export async function shutNow(): Promise<string[]> {
  const shut = shutRules(await (await theStore()).list());
  return jobs.map((job) => job.id).filter((id) => shut.has(id));
}
