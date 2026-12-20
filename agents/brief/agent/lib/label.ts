// What a ticket does on GitHub.
import { resolve } from "node:path";

import type { Ticket } from "@eve-lines/lane";

import { settingOf } from "../../../../apps/workbench/server/setting-of.ts";
import { addLabel, takeLabel } from "./github";
import { addsLabel, labelOf } from "./lane";
import { gitHubIsOpen } from "./outside";

/**
 * What a ticket does to its issue: adds its label, or takes it back. A person's no on a Flag has no label, so it touches
 * nothing on GitHub, and neither does its Undo. In production that is the sandbox, through the
 * one door. A spike writes what would happen to a file, and reaches a stand-in GitHub when it is given one.
 */
export async function labelIssue(ticket: Ticket, kind: "add-label" | "take-label"): Promise<void> {
  if (!addsLabel(ticket.rule)) throw new Error(`The rule ${ticket.rule} adds no label.`);
  const label = labelOf(ticket);
  if (label === null) return;
  if (process.env.LINES_SPIKE !== "1" || gitHubIsOpen()) await (kind === "add-label" ? addLabel(ticket.subject, label) : takeLabel(ticket.subject, label));
  if (process.env.LINES_SPIKE !== "1") return;
  const { appendFileSync } = await import("node:fs");
  const dir = resolve(settingOf(process.env, "LINES_STORE_DIR") ?? ".lines");
  appendFileSync(
    resolve(dir, "effects.jsonl"),
    `${JSON.stringify({ at: new Date().toISOString(), kind, subject: ticket.subject, label, ticket: ticket.id })}\n`,
  );
}
