// Integrations, a page of Settings: who you are here, the ways you may come in by, and what you keep here, with the applications under it.
// Nate's orders of Dec 16, C5, and of Dec 19, Phase K; and his words of that night: "Your Account needs to be named "Integrations" and moved into
// settings." The server decides all of it.
import { Button, Notice, Tag } from "@wxbase/ui";
import { useState } from "react";

import { Sentences } from "../ruleset/sentences.tsx";
import type { WayName, WaysDoor } from "./ways-door.ts";
import { WaysIn } from "./ways-in.tsx";

export type Me = { readonly name: string; readonly role: string };

/** What the person keeps here, shell Part 5: Forget deletes all of it, on the server and in this browser. */
export type Forget = () => Promise<string | null>;

export function AccountPanel({ me, ways, came = null, go, forget }: { me: Me; ways: WaysDoor; /** The way just added, on the way back from it. */ came?: WayName | null; go: { to: (url: string) => void; again: () => void }; forget?: Forget }) {
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  const forgetAll = async () => {
    if (!forget) return;
    setBusy(true);
    setWhy(null);
    const no = await forget();
    setBusy(false);
    if (no) setWhy(no);
    else go.again();
  };
  return (
    <section data-account="" aria-label="Integrations" className="grid max-w-[40rem] gap-3">
      <h2 className="m-0 font-display text-xl font-label">Integrations</h2>
      <p className="m-0 flex flex-wrap items-center gap-2 text-sm text-text-2">
        Signed in as <Tag>{me.name}</Tag> <span>{me.role}</span>
      </p>
      <WaysIn door={ways} go={go.to} came={came} />
      {forget ? (
        <div data-kept-here="" className="grid gap-2">
          <h3 className="m-0 text-sm font-label">What you keep here</h3>
          <p className="m-0 text-sm text-text-2">Your pins, your notes, and what you opened, pinned and unpinned, which Suggested is ranked from, follow you to each device you sign in on. Only you see them. They are kept in this Lines' own database, and a copy in this browser.</p>
          <div className="flex flex-wrap gap-2">
            {sure ? (
              <>
                <Button tone="primary" disabled={busy} onClick={() => void forgetAll()}>
                  Forget it all
                </Button>
                <Button tone="quiet" disabled={busy} onClick={() => setSure(false)}>
                  Keep it
                </Button>
              </>
            ) : (
              <Button disabled={busy} onClick={() => setSure(true)}>
                Forget what I kept here
              </Button>
            )}
          </div>
          {sure ? <p className="m-0 text-sm">This deletes your pins, notes and what Suggested is ranked from, here and on every device. It cannot be undone.</p> : null}
        </div>
      ) : null}
      {why ? (
        <Notice kind="warning">
          <Sentences words={why} />
        </Notice>
      ) : null}
    </section>
  );
}
