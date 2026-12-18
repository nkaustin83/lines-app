// Use your rules in your coding agent, G2 redone by Nate's order of Dec 18, item 3: one Copy button with the command for Claude Code,
// with no secret in it; the address for any other agent; and each agent a person connected, with Disconnect. The agent signs in by
// opening Lines in the browser, where the person signs in as always and presses Allow. The server decides all of it:
// server/agent-routes.ts.
import { Button, Notice } from "@wxbase/ui";
import { useEffect, useState } from "react";

import { claudeCommand, mcpAddress } from "./agent-words.ts";
import { AT } from "./hosted-place.ts";

export type Agent = { clientId: string; name: string; from: string | null; sentTo: readonly string[]; elsewhere: boolean; since: string | null };
export type AgentsDoor = {
  list(): Promise<Agent[] | string>;
  /** Null when it is done, or why not. */
  disconnect(clientId: string): Promise<string | null>;
};

const NO_ANSWER = "This Lines did not answer. Look again before you press again.";
export function agentsDoor(get: typeof fetch): AgentsDoor {
  return {
    async list() {
      try {
        const res = await get(AT.agents, { headers: { accept: "application/json" } });
        const b = (await res.json().catch(() => ({}))) as { agents?: Agent[]; why?: string };
        return res.ok && Array.isArray(b.agents) ? b.agents : (b.why ?? NO_ANSWER);
      } catch {
        return NO_ANSWER;
      }
    },
    async disconnect(clientId) {
      try {
        const res = await get(AT.agents, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ do: "disconnect", clientId }) });
        const b = ((await res.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
        return res.ok && b["disconnected"] === true ? null : typeof b["why"] === "string" ? b["why"] : NO_ANSWER;
      } catch {
        return NO_ANSWER;
      }
    },
  };
}

const when = (at: string | null) => (at ? new Date(at).toLocaleString("en", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");

/** The browser's own clipboard. */
const clipboard = (text: string): Promise<void> => navigator.clipboard.writeText(text);

export function AgentsPanel({ door, origin, copy = clipboard }: { door: AgentsDoor; origin: string; copy?: (text: string) => Promise<void> }) {
  const [agents, setAgents] = useState<Agent[] | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sure, setSure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const look = async () => {
    const got = await door.list();
    if (typeof got === "string") setWhy(got);
    else setAgents(got);
  };
  useEffect(() => void look(), []);
  const command = claudeCommand(origin);
  const disconnect = async (clientId: string) => {
    setBusy(true);
    setWhy(null);
    const no = await door.disconnect(clientId);
    setBusy(false);
    setSure(null);
    if (no) setWhy(no);
    await look();
  };
  return (
    <section data-agents="" aria-label="Use your rules in your coding agent" className="grid max-w-[40rem] gap-3">
      <h3 className="m-0 text-sm font-label">Use your rules in your coding agent</h3>
      <p className="m-0 text-sm text-text-2">Paste this in PowerShell, or in Terminal on a Mac or Linux. Claude Code opens Lines in your browser: sign in as you always do, then press Allow. No secret is in it.</p>
      <div className="flex flex-wrap items-start gap-2">
        <code data-agent-command="" className="min-w-0 flex-1 rounded-sm border border-border-2 p-2 text-xs wrap-anywhere select-all">
          {command}
        </code>
        <Button
          tone="primary"
          onClick={() =>
            void copy(command).then(
              () => setCopied(true),
              () => setWhy("Your browser would not copy it. Select the command and copy it yourself."),
            )
          }
        >
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <p className="m-0 text-sm text-text-2">
        Any other agent: add this address as an MCP server, and it signs in the same way. <code data-agent-address="" className="wrap-anywhere select-all">{mcpAddress(origin)}</code>
      </p>
      <p className="m-0 text-sm text-text-2">Every rule it asks spends the owner's AI Gateway, and each answer says what it cost.</p>
      {agents === null ? null : agents.length ? (
        <ul className="m-0 grid list-none gap-1 p-0">
          {agents.map((a) => (
            <li key={a.clientId} data-agent={a.clientId} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-label wrap-anywhere">{a.name}</span>
              <span className="text-xs text-text-2">
                {a.from ? `Named by ${a.from}. ` : ""}
                {a.elsewhere ? `Its sign-in goes to ${a.sentTo.join(", ")}, not this computer. ` : ""}
                {a.since ? `Connected ${when(a.since)}.` : ""}
              </span>
              {sure === a.clientId ? (
                <>
                  <Button disabled={busy} onClick={() => void disconnect(a.clientId)}>
                    Disconnect it
                  </Button>
                  <Button tone="quiet" onClick={() => setSure(null)}>
                    Keep it
                  </Button>
                </>
              ) : (
                <Button tone="quiet" disabled={busy} onClick={() => setSure(a.clientId)}>
                  Disconnect
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-sm text-text-2">No agent is connected.</p>
      )}
      {why ? <Notice kind="warning">{why}</Notice> : null}
    </section>
  );
}
