// People, a place of its own, for the owner alone: who waits for a yes, and who is in. Planning's word, Dec 11: "The owner gets
// People, with Admin, Member, or No for each waiting person, and Remove, which ends their sessions."
import { Button, Notice, Tag } from "@wxbase/ui";
import { useState, useSyncExternalStore } from "react";

import { type PeopleDoor, type Person, type Press, removingThem, waitingIn, waysSaid } from "./people-door.ts";

const ROLE = { owner: "Owner", admin: "Admin", member: "Member", waiting: "Waiting" } as const;

/** How a person is called here: their GitHub login, or, for one who came by email or Google, the name they gave. C12 break 7, Dec 17:
 *  an email person read as "null" on every press. */
export const nameOf = (p: Pick<Person, "login" | "name" | "email">): string => p.login || p.name || p.email || "Someone";

function Who({ p }: { p: Person }) {
  return (
    <div className="grid min-w-0 flex-1 basis-[12rem]">
      <span className="font-label wrap-anywhere">{p.name && p.name !== p.login ? p.name : nameOf(p)}</span>
      {p.login ? (
        <a href={`https://github.com/${encodeURIComponent(p.login)}`} target="_blank" rel="noreferrer" className="text-sm text-text-2 wrap-anywhere hover:underline">
          github.com/{p.login}
        </a>
      ) : p.email ? (
        <span className="text-sm text-text-2 wrap-anywhere">{p.email}</span>
      ) : null}
    </div>
  );
}

function Row({ p, door, onDone }: { p: Person; door: PeopleDoor; onDone: (words: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const press = async (what: Press, words: string) => {
    setBusy(true);
    const done = await door.press(what, p.id);
    setBusy(false);
    setSure(false);
    if (done) onDone(words);
  };
  const a = (words: string, what: Press, said: string) => (
    <Button disabled={busy} aria-label={`${words}: ${nameOf(p)}`} onClick={() => void press(what, said)}>
      {words}
    </Button>
  );
  return (
    <li data-person={p.login ?? p.id} className="grid gap-2 border-b border-border px-3 py-2 last:border-0">
      <div className="flex flex-wrap items-center gap-2">
        <Who p={p} />
        {/* Together: beside the name where they fit, and under it, on a line of their own, where they do not. */}
        <div data-row-buttons="" className="flex max-w-full flex-wrap items-center gap-2">
          {p.role === "waiting" ? (
            <>
              {a("Admin", "admin", `${nameOf(p)} is an admin.`)}
              {a("Member", "member", `${nameOf(p)} is a member.`)}
              {a("No", "remove", `You said no to ${nameOf(p)}, and nothing of them is kept.`)}
            </>
          ) : (
            <>
              <Tag>{ROLE[p.role]}</Tag>
              {p.role === "owner" ? null : (
                <>
                  {p.named ? null : p.role === "member" ? a("Make admin", "admin", `${nameOf(p)} is an admin.`) : a("Make member", "member", `${nameOf(p)} is a member.`)}
                  <Button disabled={busy} aria-expanded={sure} aria-label={`Remove: ${nameOf(p)}`} onClick={() => setSure(true)}>
                    Remove
                  </Button>
                </>
              )}
            </>
          )}
        </div>
      </div>
      {waysSaid(p) ? <p data-their-ways="" className="m-0 text-sm text-text-2">{waysSaid(p)}</p> : null}
      {p.named && p.role !== "owner" ? <p className="m-0 text-sm text-text-2">In by LINES_ADMINS, which is changed on Vercel.</p> : null}
      {sure ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="m-0 text-sm text-text-2">{removingThem(p, nameOf(p))}</p>
          {a("Remove them", "remove", `${nameOf(p)} is removed, and signed out everywhere.`)}
          <Button tone="quiet" onClick={() => setSure(false)}>
            Cancel
          </Button>
        </div>
      ) : null}
    </li>
  );
}

function Group({ title, people, door, onDone }: { title: string; people: readonly Person[]; door: PeopleDoor; onDone: (words: string) => void }) {
  return (
    <section className="grid gap-1" aria-label={title}>
      <h3 className="m-0 text-sm font-label text-text-2">{title}</h3>
      <ul className="m-0 grid list-none rounded-lg border border-border bg-surface p-0">
        {people.map((p) => (
          <Row key={p.id} p={p} door={door} onDone={onDone} />
        ))}
      </ul>
    </section>
  );
}

export function PeopleList({ door }: { door: PeopleDoor }) {
  const now = useSyncExternalStore(door.listen, door.now);
  const [said, setSaid] = useState<string | null>(null);
  const waits = waitingIn(now);
  const inside = now.people.filter((p) => p.role !== "waiting");
  return (
    <div data-people="" className="grid content-start gap-4 text-text">
      <header className="grid gap-1">
        <h2 className="m-0 font-display text-xl font-label">People</h2>
        <p className="m-0 text-sm text-text-2">An admin reads, chats, drafts, and races. A member reads, chats, and drafts. Only you accept a rule, sign its lines, and say yes here.</p>
      </header>
      {now.trouble ? <Notice kind="warning">{now.trouble}</Notice> : null}
      {said && !now.trouble ? (
        <p role="status" className="m-0 rounded-sm border border-good px-3 py-2 text-sm">
          {said}
        </p>
      ) : null}
      {waits.length ? <Group title={`Waiting for your yes: ${waits.length}`} people={waits} door={door} onDone={setSaid} /> : now.read ? <p className="m-0 text-sm text-text-2">No one waits. A person asks from the sign-in page, with Create an account.</p> : null}
      {inside.length ? <Group title={`In: ${inside.length}`} people={inside} door={door} onDone={setSaid} /> : null}
    </div>
  );
}
