// The Allow page, G2 redone: an agent asks to use this person's Lines, and they press Allow, every time a new agent connects, never
// skipped. By the orchestrator's order of Dec 18: an agent's name is its own claim, so the page shows the name, the host its
// metadata came from, and where the access will be sent, and says so plainly when that is not this computer.
import { Button, Notice } from "@wxbase/ui";
import { useEffect, useState } from "react";

import type { Agent } from "./applications-door.ts";
import { Alone } from "./alone.tsx";
import { AT } from "./hosted-place.ts";

const CONSENT = "/eve/v1/lines/auth/oauth2/consent";
const NO_ANSWER = "This Lines did not answer. Try again from your agent.";

/** Whether this page was sent here by the sign-in server to ask: its own signed query, naming the agent. */
export const asksToAllow = (search: string): boolean => {
  const q = new URLSearchParams(search);
  return !!q.get("client_id") && !!q.get("sig");
};

/** `who`: the name of the one signed in, so no one allows an agent from the wrong account. */
export function AllowPage({ get, search, go, who }: { get: typeof fetch; search: string; go: (to: string) => void; who: string }) {
  const clientId = new URLSearchParams(search).get("client_id") ?? "";
  const [agent, setAgent] = useState<Agent | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void (async () => {
      try {
        const res = await get(`${AT.agents}?client=${encodeURIComponent(clientId)}`, { headers: { accept: "application/json" } });
        const b = (await res.json().catch(() => ({}))) as { agent?: Agent; why?: string };
        if (res.ok && b.agent) setAgent(b.agent);
        else setWhy(b.why ?? NO_ANSWER);
      } catch {
        setWhy(NO_ANSWER);
      }
    })();
  }, [clientId]);
  const answer = async (accept: boolean) => {
    setBusy(true);
    setWhy(null);
    try {
      const res = await get(CONSENT, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ accept, oauth_query: search.replace(/^\?/, "") }) });
      const b = (await res.json().catch(() => ({}))) as { url?: string; error_description?: string; message?: string };
      if (res.ok && typeof b.url === "string") return go(b.url);
      setWhy(b.error_description ?? b.message ?? NO_ANSWER);
    } catch {
      setWhy(NO_ANSWER);
    }
    setBusy(false);
  };
  return (
    <Alone title="Allow an agent">
    <section data-allow="" aria-label="Allow an agent" className="grid max-w-[36rem] justify-items-center gap-3">
      {agent ? (
        <>
          <p data-allow-who="" className="m-0 text-sm text-text-2">
            Signed in as <strong className="wrap-anywhere">{who}</strong>.
          </p>
          <p className="m-0 text-md">
            <strong className="wrap-anywhere">{agent.name}</strong> asks to use your Lines: to ask your signed rules, as you.
          </p>
          <p className="m-0 text-sm text-text-2">That name is the agent's own word for itself.{agent.from ? ` It came from ${agent.from}.` : ""}</p>
          {agent.elsewhere ? (
            <Notice kind="warning">Allow sends access to {agent.sentTo.join(", ")}, which is not this computer. Allow only if you expected that.</Notice>
          ) : (
            <p className="m-0 text-sm text-text-2">Allow sends access to this computer, to the agent that opened this page.</p>
          )}
          <p className="m-0 text-sm text-text-2">Every rule it asks spends the owner's AI Gateway, and each answer says what it cost. You can disconnect it in Settings, Integrations.</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button tone="primary" disabled={busy} onClick={() => void answer(true)}>
              Allow
            </Button>
            <Button disabled={busy} onClick={() => void answer(false)}>
              Don't allow
            </Button>
          </div>
        </>
      ) : null}
      {why ? <Notice kind="warning">{why}</Notice> : null}
    </section>
    </Alone>
  );
}
