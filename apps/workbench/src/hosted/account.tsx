// Your account: who you are here, how you came in, and GitHub linked or not, with the press to link or unlink it. Nate's order of
// Dec 16, C5: "A signed-in person may link GitHub from their own page, by a press, and unlink it." The server decides all of it.
import { Button, Notice, Tag } from "@wxbase/ui";
import { useState } from "react";

import { type AccountDoor, cameByGitHub, type Me } from "./account-door.ts";

/** What the person keeps here, shell Part 5: Forget deletes all of it, on the server and in this browser. */
export type Forget = () => Promise<string | null>;

export function AccountPanel({ me, gitHubOn, door, go, forget }: { me: Me; gitHubOn: boolean; door: AccountDoor; go: { to: (url: string) => void; again: () => void }; forget?: Forget }) {
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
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
      {why ? <Notice kind="warning">{why}</Notice> : null}
    </section>
  );
}
