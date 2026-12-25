// The pages with one thing in their middle: signing in, being turned away, and waiting. Nate's picks, Dec 11, from three of each:
// "Sign-in page: B. Refused page: B." And his words: "I also noticed we don't have a create account portal or method - that
// needs to exist."
import { Button, Tag } from "@wxbase/ui";
import { type FormEvent, type ReactNode, StrictMode, useId, useState } from "react";
import { createRoot } from "react-dom/client";

import { hasAt, NAME_HAS_AT } from "../../server/names.ts";
import { drawnIn, FIGURES, WORDS } from "../first-fonts.ts";
import { inLook } from "../mount.tsx";
import { MARK } from "../page.ts";
import { Sentences } from "../ruleset/sentences.tsx";
import type { CodeDoor } from "./code-door.ts";
import type { ToSet, Ways } from "./hosted-place.ts";

// Nate's mark, drawn in the ink of the words under it.
const MARK_STYLE = { maskImage: `url(${JSON.stringify(MARK)})`, maskSize: "100% 100%", width: 40, height: 40 };

export function Alone({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main data-alone="" className="flex min-h-dvh flex-col items-center justify-center gap-2 bg-bg p-6 text-center text-text">
      <span aria-hidden="true" data-mark="" className="mb-3 block bg-current" style={MARK_STYLE} />
      <h1 className="m-0 font-display text-xl font-label">{title}</h1>
      {children}
    </main>
  );
}
export const Words = ({ children }: { children: ReactNode }) => <p className="m-0 max-w-[46ch] text-text-2">{children}</p>;
export const Buttons = ({ children }: { children: ReactNode }) => <div className="mt-4 flex flex-wrap justify-center gap-2">{children}</div>;

const FIELD = "w-full rounded-sm border border-border-2 bg-bg px-2 py-[6px] text-sm text-text";

/** The email box: an address, a code sent to it, and the code given back. With create, a name too. Nate's order of Dec 16, C9. */
function ByCode({ codes, create, done }: { codes: CodeDoor; create: boolean; done: (to: string) => void }) {
  const id = useId();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [at, setAt] = useState<"address" | "code">("address");
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    if (create && hasAt(name)) return setWhy(NAME_HAS_AT);
    setBusy(true);
    setWhy(null);
    const got = await codes.send(email, create);
    setBusy(false);
    if (!got.ok) return setWhy(got.why);
    setCode("");
    setAt("code");
  };
  const enter = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setWhy(null);
    const got = await codes.enter(email, code, create ? name : undefined);
    setBusy(false);
    if (got.ok) return done(got.to);
    setWhy(got.why);
    if (got.spent) setCode("");
  };
  return (
    <div data-by-code={at} data-busy={busy ? "" : undefined} className="mt-2 grid w-full max-w-[22rem] gap-2 text-left">
      {at === "address" ? (
        <form className="grid gap-2" onSubmit={send}>
          {create ? (
            <label className="grid gap-1 text-sm text-text-2" htmlFor={`${id}-name`}>
              Your name
              <input id={`${id}-name`} className={FIELD} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} required />
            </label>
          ) : null}
          <label className="grid gap-1 text-sm text-text-2" htmlFor={`${id}-email`}>
            Email
            <input id={`${id}-email`} className={FIELD} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" maxLength={254} required />
          </label>
          <Button type="submit" disabled={busy || !email.trim() || (create && !name.trim())}>
            {busy ? "Sending…" : "Email me a code"}
          </Button>
        </form>
      ) : (
        <form className="grid gap-2" onSubmit={enter}>
          <p className="m-0 flex flex-wrap items-center gap-1 text-sm text-text-2">
            A code is on its way to <Tag>{email.trim()}</Tag> It works for 5 minutes.
          </p>
          <label className="grid gap-1 text-sm text-text-2" htmlFor={`${id}-code`}>
            The code
            <input id={`${id}-code`} className={`${FIELD} font-mono tracking-[0.3em]`} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} autoComplete="one-time-code" inputMode="numeric" pattern="\d{6}" required />
          </label>
          <Button type="submit" tone="primary" disabled={busy || code.length !== 6}>
            {busy ? "Checking…" : create ? "Create my account" : "Sign in"}
          </Button>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => void send()}>
              Send a new code
            </Button>
            <Button disabled={busy} onClick={() => (setAt("address"), setWhy(null))}>
              Use another address
            </Button>
          </div>
        </form>
      )}
      {why ? (
        <p role="alert" data-why="" className="m-0 text-sm text-text">
          {why}
        </p>
      ) : null}
    </div>
  );
}

/** One line, the same to everyone, so it tells nobody who has an account here: Nate's order of Dec 19, Phase K, item 12. */
const OTHER_WAYS = "Have an account already? Sign in the way you made it, then add other ways in Settings, Integrations.";

type SignInGo = { in: () => void; google: () => void; create: () => void; createGoogle: () => void; home: () => void; done: (to: string) => void };

/**
 * Signing in, or Create an account: one button for each way that is on here, and the email box when a code may be sent. With no
 * sign-in here, why, and a way back. Nate's order of Dec 16, C9; ways A and who A, planning's leans.
 */
export function SignIn({ setUp, ways, codes, creating = false, go }: { setUp: boolean; ways: Ways; codes?: CodeDoor | undefined; creating?: boolean; go: SignInGo }) {
  const [create, setCreate] = useState(creating);
  const email = ways.email && codes;
  // With GitHub alone, Create an account goes straight there, as it did before.
  const onlyGitHub = ways.github && !ways.google && !email;
  if (!setUp)
    return (
      <Alone title="Sign in to Lines">
        <Words>Sign-in is not set up here yet. This Lines&apos; owner sets it up.</Words>
        <Buttons>
          <Button onClick={go.home}>Back to Lines</Button>
        </Buttons>
      </Alone>
    );
  return (
    <Alone title={create ? "Create an account" : "Sign in to Lines"}>
      <Words>{create ? "Make an account to ask to join. This Lines' owner says yes or no before you are let in." : "Sign in, or create an account to ask to join."}</Words>
      <Buttons>
        {ways.github ? (
          <Button tone="primary" onClick={create ? go.create : go.in}>
            {create ? "Create with GitHub" : "Sign in with GitHub"}
          </Button>
        ) : null}
        {ways.google ? (
          <Button tone={ways.github ? "plain" : "primary"} onClick={create ? go.createGoogle : go.google}>
            {create ? "Create with Google" : "Sign in with Google"}
          </Button>
        ) : null}
        {!create && onlyGitHub ? <Button onClick={go.create}>Create an account</Button> : null}
      </Buttons>
      {email ? (
        <>
          {ways.github || ways.google ? <p className="m-0 mt-3 text-sm text-text-2">or with a code by email</p> : null}
          <ByCode key={create ? "create" : "in"} codes={codes} create={create} done={go.done} />
        </>
      ) : null}
      {onlyGitHub || create ? null : <p className="m-0 mt-4 max-w-[46ch] text-sm text-text-2">{OTHER_WAYS}</p>}
      {onlyGitHub ? null : (
        <Buttons>
          <Button onClick={() => setCreate(!create)}>{create ? "I have an account: sign in" : "Create an account"}</Button>
        </Buttons>
      )}
    </Alone>
  );
}

/** Turned away. It names the account they came as, and never an admin or the owner. */
export function TurnedAway({ cameAs, more = false, go }: { cameAs: string | null; /** More than one way in is on here. */ more?: boolean; go: { create: () => void; another: () => void; home: () => void } }) {
  return (
    <Alone title="Ask the owner">
      <Words>You have no account here yet. Create one, and this Lines&apos; owner says yes or no.</Words>
      {more ? <p className="m-0 mt-2 max-w-[46ch] text-sm text-text-2">{OTHER_WAYS}</p> : null}
      {cameAs ? (
        <p className="m-0 mt-2 flex flex-wrap items-center justify-center gap-2 text-sm text-text-2">
          You came from GitHub as <Tag>{cameAs}</Tag>
        </p>
      ) : null}
      <Buttons>
        <Button tone="primary" onClick={go.create}>
          Create an account
        </Button>
        {cameAs ? <Button onClick={go.another}>Try another account</Button> : null}
        <Button onClick={go.home}>Back to Lines</Button>
      </Buttons>
    </Alone>
  );
}

/** An account that waits for the owner's yes. */
export function Waiting({ handle, toSet, go }: { handle: string; toSet?: ToSet | undefined; go: { look: () => void; out: () => Promise<string | null> } }) {
  const [told, setTold] = useState<string | null>(null);
  return (
    <Alone title="Your account is made">
      <Words>It waits for the owner's yes. Lines shows them that you asked. You can close this page, and come back.</Words>
      <p className="m-0 mt-2 flex flex-wrap items-center justify-center gap-2 text-sm text-text-2">
        Signed in as <Tag>{handle}</Tag>
      </p>
      {toSet ? (
        <div data-to-set="" className="m-0 mt-3 grid max-w-[46ch] gap-2 text-sm text-text-2">
          <p className="m-0">Is this your own Lines? It names you by your GitHub handle, and a handle can change hands. So it also needs GitHub&apos;s number for your account, and it does not have it.</p>
          <p className="m-0">
            On Vercel, in this project&apos;s Settings, Environment Variables, {toSet.setting === "LINES_ADMINS" ? <>write yourself in <Tag>LINES_ADMINS</Tag> as</> : <>set <Tag>{toSet.setting}</Tag> to</>} <Tag>{toSet.entry}</Tag>, and deploy again. Then you are in.
          </p>
        </div>
      ) : null}
      {told ? (
        <p role="status" className="m-0 text-sm text-attn">
          {told}
        </p>
      ) : null}
      <Buttons>
        <Button tone="primary" onClick={go.look}>
          Look again
        </Button>
        <Button onClick={() => void go.out().then(setTold)}>Sign out</Button>
      </Buttons>
    </Alone>
  );
}

/** Whether this person is signed in is not known, since the server did not say, or not in time. So it says nothing of signing in, and opens nothing. */
export function NoAnswer({ unsaid, again }: { unsaid: string; again: () => void }) {
  return (
    <Alone title="No answer yet">
      <Words>
        <Sentences words={`${unsaid} Reload the page to look again.`} />
      </Words>
      <Buttons>
        <Button tone="primary" onClick={again}>
          Reload
        </Button>
      </Buttons>
    </Alone>
  );
}

/** `faces` are the fonts its first words are drawn in: those its page's head asks for, vite.config.ts. */
export function showAlone(title: string, what: ReactNode, faces: readonly string[] = [WORDS, FIGURES]): void {
  inLook();
  document.title = title;
  const root = document.getElementById("root");
  if (!root) throw new Error("The page has no root element.");
  drawnIn(faces, () => createRoot(root).render(<StrictMode>{what}</StrictMode>));
}
