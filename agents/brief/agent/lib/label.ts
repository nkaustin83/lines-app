// What a ticket does on GitHub.
import { resolve } from "node:path";

import type { Ticket } from "@eve-lines/lane";

import { addLabel, takeLabel } from "./github";
import { addsLabel } from "./lane";
import { gitHubIsOpen } from "./outside";

/**
 * What a ticket does to its issue: adds its label, or takes it back. In production that is the sandbox, through the
 * one door. A spike writes what would happen to a file, and reaches a stand-in GitHub when it is given one.
 */
export async function labelIssue(ticket: Ticket, kind: "add-label" | "take-label"): Promise<void> {
  if (!addsLabel(ticket.rule)) throw new Error(`The rule ${ticket.rule} adds no label.`);
  if (process.env.LINES_SPIKE !== "1" || gitHubIsOpen()) await (kind === "add-label" ? addLabel(ticket) : takeLabel(ticket));
  if (process.env.LINES_SPIKE !== "1") return;
  const { appendFileSync } = await import("node:fs");
  const dir = resolve(process.env.LINES_STORE_DIR ?? ".lines");
  appendFileSync(
    resolve(dir, "effects.jsonl"),
    `${JSON.stringify({ at: new Date().toISOString(), kind, subject: ticket.subject, label: ticket.pick, ticket: ticket.id })}\n`,
  );
}
