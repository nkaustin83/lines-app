// The Allow page, G2 redone: an agent asks to use this person's Lines, and they press Allow, every time a new agent connects, never
// skipped. By the orchestrator's order of Dec 18: an agent's name is its own claim, so the page shows the name, the host its
// metadata came from, and where the access will be sent, and says so plainly when that is not this computer.
import { Button, Notice } from "@wxbase/ui";
import { useEffect, useState } from "react";

import { BOTH_AT_ONCE, type Kind, kindOf, NOT_OURS, SCOPE_OF, takesOurName, TERMINAL_ID } from "../../server/kinds.ts";
import type { Agent } from "./applications-door.ts";
import { Sentences } from "../ruleset/sentences.tsx";
import { Alone } from "./alone.tsx";
import { AT } from "./hosted-place.ts";

const CONSENT = "/eve/v1/lines/auth/oauth2/consent";
const NO_ANSWER = "This Lines did not answer. Try again from your agent.";

/** Whether this page was sent here by the sign-in server to ask: its own signed query, naming the agent. */
export const asksToAllow = (search: string): boolean => {
  const q = new URLSearchParams(search);
  return !!q.get("client_id") && !!q.get("sig");
};

/**
 * What is asked for, by its scope alone, or null for both at once. The server has held the address to it before this page opens, and this
 * page names no address it does not call: scripts/check-hosted.mjs.
 */
export const kindIn = (search: string): Kind | null => {
  const scopes = new URLSearchParams(search).getAll("scope").flatMap((s) => s.split(/\s+/));
  return kindOf(scopes) ?? (scopes.includes(SCOPE_OF.read) ? null : "ask");
};
export const TO_ASK = "Allow an agent";
export const TO_READ = "Allow an application to read";
/** The page's own title, by what is asked for. */
export const allowTitle = (search: string): string => (kindIn(search) === "read" ? TO_READ : TO_ASK);

/**
 * What one that only reads is let see, and what it costs: planning's words of Dec 20, mended where the code made them untrue. It reads the
 * rules as this Lines runs them, and not a draft or one that is off, which a person does see here. The owner reads everyone's asks, and
 * anyone else their own; no row keeps a word of what was asked. And any application may ask to read, so only of Lines' own is it said that it
 * stops by itself: of another, that nothing here holds it to a pace.
 */
export const readWords = (owner: boolean, /** It is Lines' own app in the terminal. */ ours: boolean) => ({
  asks: `asks to read your Lines: the rules that are on, the last Brief, and ${owner ? "every ask made here" : "your own asks"}, but never what was asked.`,
  cannot: "It cannot ask a rule, give a yes, or change anything.",
  costs: `Reading spends nothing from the owner's AI Gateway. While it reads, it uses this Lines' hosting and database. ${ours ? "It stops by itself after 5 minutes with nothing new." : "It may read as often as it likes until you disconnect it."} It asks you again here each time it connects anew, such as on another computer. Disconnect, in Settings, Integrations, ends it on all of them.`,
});
/** For Lines' own app, in place of where its name came from: any program here can use it, and saying it is Lines' would read like proof. */
export const ANYONE_HERE = "Any program on this computer can use that name. Allow only if you just opened Lines in your terminal.";

/** `who`: the name of the one signed in, so no one allows an agent from the wrong account. `owner`: they own this Lines, so they see every ask. */
export function AllowPage({ get, search, go, who, owner = false }: { get: typeof fetch; search: string; go: (to: string) => void; who: string; owner?: boolean }) {
  const clientId = new URLSearchParams(search).get("client_id") ?? "";
  const kind = kindIn(search);
  const reads = kind === "read" ? readWords(owner, clientId === TERMINAL_ID) : null;
  const it = reads ? "application" : "agent";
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
    <Alone title={allowTitle(search)}>
    <section data-allow={kind ?? ""} aria-label={allowTitle(search)} className="grid max-w-[36rem] justify-items-center gap-3">
      {kind === null ? <Notice kind="warning">{BOTH_AT_ONCE}</Notice> : null}
      {agent && kind !== null ? (
        <>
          {/* First, since the line under it reads word for word as ours does. It refuses nothing. */}
          {takesOurName(agent) ? <div data-not-ours=""><Notice kind="warning">{NOT_OURS}</Notice></div> : null}
          <p data-allow-who="" className="m-0 text-sm text-text-2">
            Signed in as <strong className="wrap-anywhere">{who}</strong>.
          </p>
          <p className="m-0 text-md">
            <strong className="wrap-anywhere">{agent.name}</strong> {reads ? reads.asks : "asks to use your Lines: to ask your signed rules, as you."}
          </p>
          {reads ? <p className="m-0 text-md">{reads.cannot}</p> : null}
          <p className="m-0 text-sm text-text-2">{agent.clientId === TERMINAL_ID ? ANYONE_HERE : `That name is the ${it}'s own word for itself.${agent.from ? ` It came from ${agent.from}.` : ""}`}</p>
          {agent.elsewhere ? (
            <Notice kind="warning">Allow sends access to {agent.sentTo.join(", ")}, which is not this computer. Allow only if you expected that.</Notice>
          ) : (
            <p className="m-0 text-sm text-text-2">Allow sends access to this computer, to the {it} that opened this page.</p>
          )}
          <p className="m-0 text-sm text-text-2">{reads ? reads.costs : "Every rule it asks spends the owner's AI Gateway, and each answer says what it cost. You can disconnect it in Settings, Integrations."}</p>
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
      {why ? <Notice kind="warning"><Sentences words={why} plain /></Notice> : null}
    </section>
    </Alone>
  );
}
