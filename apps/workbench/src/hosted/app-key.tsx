// The owner's box for Lines' GitHub App key, in Settings, People, C6. Nate pastes the key GitHub gave him, or picks its .pem file; the
// server seals it, and it is never shown again. "Own tokens only" keeps every write to a person's own GitHub token.
import { Button, Notice, Tag } from "@wxbase/ui";
import { useEffect, useId, useState } from "react";

import type { AppKey, AppKeyDoor } from "./app-key-door.ts";

const FIELD = "w-full rounded-sm border border-border-2 bg-bg px-2 py-[6px] font-mono text-xs text-text";

export function AppKeyBox({ door }: { door: AppKeyDoor }) {
  const id = useId();
  const [now, setNow] = useState<AppKey | null>(null);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const took = (got: AppKey | { why: string }, words: string | null) => {
    setBusy(false);
    if ("why" in got) return setWhy(got.why);
    setNow(got);
    setWhy(null);
    setSaid(words);
  };
  useEffect(() => {
    void door.look().then((got) => took(got, null));
  }, [door]);
  const keep = async () => {
    setBusy(true);
    setSaid(null);
    const got = await door.keep(key);
    if (!("why" in got)) setKey("");
    took(got, "The key is kept, sealed. It is not shown again.");
  };
  const flip = async (on: boolean) => {
    setBusy(true);
    setSaid(null);
    took(await door.ownTokensOnly(on), on ? "Own tokens only: Lines writes only with a person's own GitHub." : "Lines writes for people with no GitHub through its GitHub App.");
  };
  return (
    <section data-app-key={now?.kept ? "kept" : "none"} aria-label="Lines' GitHub App key" className="grid max-w-[40rem] gap-2 border-t border-border-2 pt-4">
      <h3 className="m-0 text-sm font-label">Lines&apos; GitHub App key</h3>
      <p className="m-0 text-sm text-text-2">
        People with no GitHub change rules through this Lines&apos; own GitHub App. Its commits name them and their Lines account.
      </p>
      {now ? (
        <p className="m-0 flex flex-wrap items-center gap-2 text-sm text-text-2">
          {now.kept ? (
            <>
              A key is kept, sealed{now.keptAt ? <Tag>{`since ${new Date(now.keptAt).toLocaleDateString()}`}</Tag> : null}
            </>
          ) : (
            "No key is kept: people with no GitHub cannot change rules yet."
          )}
        </p>
      ) : null}
      <label className="grid gap-1 text-sm text-text-2" htmlFor={`${id}-key`}>
        {now?.kept ? "A new key, to take its place" : "The App's private key"}
        <textarea id={`${id}-key`} className={FIELD} rows={4} value={key} onChange={(e) => setKey(e.target.value)} placeholder="Paste the whole .pem file" spellCheck={false} autoComplete="off" />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button tone="primary" disabled={busy || !key.trim()} onClick={() => void keep()}>
          Keep this key
        </Button>
        <label className="text-sm text-text-2">
          or pick its .pem file{" "}
          <input type="file" accept=".pem" className="text-sm" onChange={(e) => void e.target.files?.[0]?.text().then(setKey)} />
        </label>
      </div>
      {now ? (
        <label className="flex items-center gap-2 text-sm text-text-2">
          <input type="checkbox" className="accent-text" checked={now.ownTokensOnly} disabled={busy} onChange={(e) => void flip(e.target.checked)} />
          Own tokens only: Lines writes only with a person&apos;s own GitHub, as before
        </label>
      ) : null}
      {said ? (
        <p role="status" className="m-0 text-sm text-text">
          {said}
        </p>
      ) : null}
      {why ? <Notice kind="warning">{why}</Notice> : null}
    </section>
  );
}
