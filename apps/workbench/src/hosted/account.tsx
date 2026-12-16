// Your account: who you are here, how you came in, and GitHub linked or not, with the press to link or unlink it. Nate's order of
// Dec 16, C5: "A signed-in person may link GitHub from their own page, by a press, and unlink it." The server decides all of it.
import { Button, Notice, Tag } from "@wxbase/ui";
import { useState } from "react";

import { type AccountDoor, cameByGitHub, type Me } from "./account-door.ts";

export function AccountPanel({ me, gitHubOn, door, go }: { me: Me; gitHubOn: boolean; door: AccountDoor; go: { to: (url: string) => void; again: () => void } }) {
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  const byGitHub = cameByGitHub(me);
  const link = async () => {
    setBusy(true);
    setWhy(null);
    const got = await door.link();
    if ("to" in got) return go.to(got.to);
    setBusy(false);
    setWhy(got.why);
  };
  const unlink = async () => {
    setBusy(true);
    setWhy(null);
    const no = await door.unlink();
    setBusy(false);
    if (no) setWhy(no);
    else go.again();
  };
  return (
    <section data-account="" aria-label="Your account" className="grid max-w-[40rem] gap-3">
      <h2 className="m-0 font-display text-lg font-label">Your account</h2>
      <p className="m-0 flex flex-wrap items-center gap-2 text-sm text-text-2">
        Signed in as <Tag>{me.name}</Tag> <span>{me.role}</span>
      </p>
      <div data-github={me.github ? "linked" : "none"} className="grid gap-2">
        <h3 className="m-0 text-sm font-label">GitHub</h3>
        {me.github ? (
          <p className="m-0 flex flex-wrap items-center gap-2 text-sm text-text-2">
            Linked as <Tag>{me.github}</Tag>
            {byGitHub ? <span>You came in by GitHub, so it is your way in here, and it stays.</span> : null}
          </p>
        ) : (
          <p className="m-0 text-sm text-text-2">Not linked. Link it to change rules with your own GitHub account, where this Lines asks for it.</p>
        )}
        <div className="flex flex-wrap gap-2">
          {!me.github && gitHubOn ? (
            <Button tone="primary" disabled={busy} onClick={() => void link()}>
              Link GitHub
            </Button>
          ) : null}
          {me.github && !byGitHub ? (
            <Button disabled={busy} onClick={() => void unlink()}>
              Unlink GitHub
            </Button>
          ) : null}
        </div>
      </div>
      {why ? <Notice kind="warning">{why}</Notice> : null}
    </section>
  );
}
