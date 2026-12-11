// The rule, run. Only a step reaches this: the part of the tool that waits cannot hold Node's own modules.
import { decide, jobFromRule, loadLines, type TicketStore } from "@eve-lines/lane";

import extension from "../extension";
import { NONE, type Card } from "./card";

/** The lane keeps tickets and a call log. A mount needs neither: its answer goes straight to the agent's own code. */
const nowhere = { put() {}, logCall() {} } as unknown as TicketStore;

/** What to ask, or null when the rule has nothing to ask. */
export async function cardFor(about: string, title: string, body: string): Promise<Card | null> {
  const { rule, lines, model } = extension.config;
  const run = jobFromRule(rule);
  const line = loadLines(lines ?? { version: 1, lines: [] }, [run]).open.get(run.id);

  let order = Object.keys(run.options);
  let lead: string | null = null;
  if (line !== undefined) {
    // No line files here: a file line has to close by itself when Undo gets too common, and a mount keeps no record of
    // undos. So a sure answer leads, and a person says yes.
    const decision = await decide({ job: run, subject: about, state: { title, body }, model: model ?? line.model, line: { ...line, file: null }, store: nowhere });
    const picks = decision.tickets.map((ticket) => ticket.pick);
    order = [...new Set([...picks, ...order])];
    if (decision.result.band !== "unsure") lead = picks[0] ?? null;
  }
  if (lead === null && run.floor === "skip") return null;

  return {
    prompt: lead === null ? `${run.instructions}\n${about}: ${title}` : `Looks like ${lead}. ${run.options[lead]}\n${about}: ${title}`,
    lead,
    options: [...order.map((id) => ({ id, label: id, description: run.options[id] })), { id: NONE, label: "None of these" }],
  };
}
