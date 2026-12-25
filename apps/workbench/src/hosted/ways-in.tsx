// Ways in, a part of Settings, Integrations: each way this Lines has turned on, whether it is added, and the press to add it or take it off. Nate's
// order of Dec 19, Phase K. Any of them opens the same account. The server decides all of it: server/ways.ts.
import { Button, Notice, Tag } from "@wxbase/ui";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";

import { Sentences } from "../ruleset/sentences.tsx";
import { added, type MyWays, removed, removing, rowsOf, saidOf, WAY, type WayName, type WayRow, type WaysDoor } from "./ways-door.ts";

const FIELD = "w-full rounded-sm border border-border-2 bg-bg px-2 py-[6px] text-sm text-text";
type Said = { readonly kind: "done" | "no"; readonly words: string };

/** An address, a code sent to it, and the code given back. */
function AddAddress({ door, done, look, leave }: { door: WaysDoor; done: () => void; /** After a press that failed: it may have been done. */ look: () => void; leave: () => void }) {
  const id = useId();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [at, setAt] = useState<"address" | "code">("address");
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  // Each step begins in its field, so a person who came by the keyboard goes on by it.
  useEffect(() => field.current?.focus(), [at]);
  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setWhy(null);
    const no = await door.code(email);
    setBusy(false);
    if (no) return setWhy(no.why);
    setCode("");
    setAt("code");
  };
  const enter = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setWhy(null);
    const no = await door.enter(email, code);
    setBusy(false);
    if (!no) return done();
    setWhy(no.why);
    if (no.spent) setCode("");
    look();
  };
  return (
    <div data-add-address={at} data-busy={busy ? "" : undefined} className="grid gap-3 pt-1">
      {at === "address" ? (
        <form className="grid gap-3" onSubmit={send}>
          <label className="grid gap-1 text-sm" htmlFor={`${id}-email`}>
            Your email address
            <input ref={field} id={`${id}-email`} className={`${FIELD} max-w-[22rem]`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" maxLength={254} required />
          </label>
          <p className="m-0 text-sm text-text-2">Lines sends a 6 digit code to it. It is added when you type the code.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" tone="primary" disabled={busy || !email.trim()}>
              {busy ? "Sending…" : "Email me a code"}
            </Button>
            <Button tone="quiet" disabled={busy} onClick={leave}>
              Not now
            </Button>
          </div>
        </form>
      ) : (
        <form className="grid gap-3" onSubmit={enter}>
          <p className="m-0 flex flex-wrap items-center gap-1 text-sm">
            A code is on its way to <Tag>{email.trim()}</Tag> It works for 5 minutes.
          </p>
          <label className="grid gap-1 text-sm" htmlFor={`${id}-code`}>
            The code
            <input ref={field} id={`${id}-code`} className={`${FIELD} max-w-[10rem] font-mono tracking-[0.3em]`} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} autoComplete="one-time-code" inputMode="numeric" pattern="\d{6}" required />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" tone="primary" disabled={busy || code.length !== 6}>
              {busy ? "Checking…" : "Add it"}
            </Button>
            <Button disabled={busy} onClick={() => void send()}>
              Send a new code
            </Button>
            <Button disabled={busy} onClick={() => (setAt("address"), setWhy(null))}>
              Use another address
            </Button>
            <Button tone="quiet" disabled={busy} onClick={leave}>
              Not now
            </Button>
          </div>
        </form>
      )}
      {why ? (
        <div role="alert">
          <Notice kind="warning">
            <Sentences words={why} />
          </Notice>
        </div>
      ) : null}
    </div>
  );
}

export function WaysIn({ door, go, came = null }: { door: WaysDoor; go: (to: string) => void; /** The way just added, on the way back from it. */ came?: WayName | null }) {
  const [mine, setMine] = useState<MyWays | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<WayName | null>(null);
  const [said, setSaid] = useState<Said | null>(came ? { kind: "done", words: added(came) } : null);
  const head = useRef<HTMLHeadingElement>(null);
  const read = async () => {
    const got = await door.read();
    if ("ways" in got) setMine(got);
    else setSaid({ kind: "no", words: got.why });
  };
  useEffect(() => void read(), [door]);
  const finish = async (words: string) => {
    await read();
    setOpen(null);
    setSaid({ kind: "done", words });
    head.current?.focus();
  };
  /** A press that failed may have been done all the same. So the list is read again, and where it is done, that is what is said. */
  const lookAfter = async (way: WayName, isDone: (there: boolean) => boolean, words: string) => {
    const got = await door.read();
    if (!("ways" in got)) return;
    setMine(got);
    if (isDone(got.ways.some((w) => w.way === way))) await finish(words);
  };
  const begin = async (way: WayName) => {
    setSaid(null);
    if (way === "email") return setOpen("email");
    setBusy(true);
    const got = await door.add(way);
    if ("to" in got) return go(got.to);
    setBusy(false);
    setSaid({ kind: "no", words: got.why });
  };
  const remove = async (way: WayName) => {
    setBusy(true);
    setSaid(null);
    const no = await door.remove(way);
    setBusy(false);
    if (!no) return finish(removed(way));
    setSaid({ kind: "no", words: no.why });
    await lookAfter(way, (there) => !there, removed(way));
  };
  const row = ({ way, is }: WayRow) => {
    const sure = open === way && is !== null;
    const typing = open === way && is === null;
    return (
      <li key={way} data-way={way} data-added={is ? (is.came ? "came" : "yes") : "no"} className="grid gap-1 border-t border-border py-3 last:border-b">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-label">{WAY[way]}</span>
          {is?.as ? <Tag>{is.as}</Tag> : null}
          <span className="ml-auto flex flex-wrap gap-1">
            {!is && !typing ? (
              <Button disabled={busy} onClick={() => void begin(way)}>
                {way === "email" ? "Add an email address" : `Add ${WAY[way]}`}
              </Button>
            ) : null}
            {is && !is.came && !is.also && !sure ? (
              <Button tone="quiet" disabled={busy} aria-label={`Remove ${WAY[way]}`} onClick={() => (setSaid(null), setOpen(way))}>
                Remove
              </Button>
            ) : null}
            {sure ? (
              <>
                <Button disabled={busy} onClick={() => void remove(way)}>
                  Remove it
                </Button>
                <Button tone="quiet" disabled={busy} onClick={() => setOpen(null)}>
                  Keep it
                </Button>
              </>
            ) : null}
          </span>
        </div>
        {typing ? <AddAddress door={door} done={() => void finish(added("email"))} look={() => void lookAfter("email", (there) => there, added("email"))} leave={() => setOpen(null)} /> : <p className="m-0 text-sm text-text-2">{sure ? removing(way) : saidOf(way, is)}</p>}
      </li>
    );
  };
  return (
    <div data-ways="" className="grid gap-2">
      <h3 ref={head} tabIndex={-1} className="m-0 text-sm font-label outline-none">
        Ways in
      </h3>
      <p className="m-0 text-sm text-text-2">Each way you add opens this same account, with the same role, pins, notes and keys.</p>
      {said ? (
        said.kind === "done" ? (
          <p role="status" className="m-0 rounded-sm border border-good px-3 py-2 text-sm">
            {said.words}
          </p>
        ) : (
          <div role="alert">
            <Notice kind="warning">
              <Sentences words={said.words} />
            </Notice>
          </div>
        )
      ) : null}
      {mine ? <ul className="m-0 grid list-none p-0">{rowsOf(mine).map(row)}</ul> : null}
    </div>
  );
}
