// The setup page, by Nate's order of Dec 16, Phase D: "one Deploy button and one setup page in the app. No terminal. No hand-run SQL.
// No second deploy." The setup code first; then, in order, email codes if wanted, the GitHub App, the owner, the repos, Slack, and the
// Brief's channel. The server decides all of it: hosted-setup.ts. In Lines' look, light and dark, with Lines' own parts.
import { Button, Notice, Tag } from "@wxbase/ui";
import { type FormEvent, type ReactNode, useCallback, useEffect, useId, useState } from "react";

import { hasAt, NAME_HAS_AT } from "../../server/names.ts";
import { Alone, Buttons, Words } from "../hosted/alone.tsx";
import type { CodeDoor } from "../hosted/code-door.ts";
import { ifKeptElsewhere, installOn } from "../ruleset/elsewhere.ts";
import { clockOf, ended } from "./claim-time.ts";
import { type Full, isFull, postManifest, type SetupDoor, type SetupState } from "./setup-door.ts";

const FIELD = "w-full rounded-sm border border-border-2 bg-bg px-2 py-[6px] text-sm text-text";
const SECRET_WORDS =
  "Lines made its own secret, and keeps it beside your data. A database that leaks only in part is safer with one of your own: in Vercel, your project, Settings, Environment Variables, add BETTER_AUTH_SECRET, 32 or more random characters, and redeploy. Do it before you paste a key here, or after, paste the keys again: what was kept under one secret cannot be read under another.";

export type SetupGo = { to: (url: string) => void; again: () => void; signIn: { github: () => void; google: () => void }; codes?: CodeDoor | undefined; doc: Document };

function Step({ n, title, done, children }: { n: number; title: string; done: boolean; children?: ReactNode }) {
  return (
    <section data-step={n} data-done={done ? "" : undefined} className="grid w-full max-w-[34rem] gap-2 border-t border-border-2 pt-4 text-left">
      <h2 className="m-0 flex items-center gap-2 text-base font-label">
        <span className="text-text-2">{n}.</span> {title} {done ? <Tag tone="good">Done</Tag> : null}
      </h2>
      {children}
    </section>
  );
}

/** A line with a tag in it: the tag stays in the sentence, and the line wraps around it. */
const Line = ({ children }: { children: ReactNode }) => <p className="m-0 flex max-w-[46ch] flex-wrap items-center gap-x-1 gap-y-1 text-text-2">{children}</p>;

function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <label className="grid gap-1 text-sm text-text-2" htmlFor={id}>
      {label}
      {children(id)}
    </label>
  );
}

/** One press, with its trouble said where it was pressed. */
function usePress(door: SetupDoor, again: () => void) {
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  const run = async (body: Record<string, unknown>, then?: (b: Record<string, unknown>) => void) => {
    setBusy(true);
    setWhy(null);
    const got = await door.press(body);
    setBusy(false);
    if (!got.ok) return setWhy(got.why);
    if (then) then(got.body);
    else again();
  };
  return { busy, why, run, setWhy };
}

function CodeStep({ door, again }: { door: SetupDoor; again: () => void }) {
  const [code, setCode] = useState("");
  const { busy, why, run } = usePress(door, again);
  return (
    <form className="grid w-full max-w-[22rem] gap-2 text-left" onSubmit={(e) => (e.preventDefault(), void run({ do: "code", code }))}>
      <Field label="Setup code">{(id) => <input id={id} className={FIELD} type="password" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" required />}</Field>
      <Button type="submit" tone="primary" disabled={busy || !code}>
        {busy ? "Checking…" : "Go on"}
      </Button>
      {why ? <p role="alert" className="m-0 text-sm text-text">{why}</p> : null}
    </form>
  );
}

function EmailStep({ s, door, again }: { s: Full; door: SetupDoor; again: () => void }) {
  const [key, setKey] = useState("");
  const [from, setFrom] = useState("");
  const { busy, why, run } = usePress(door, again);
  return (
    <Step n={1} title="Email codes" done={s.email}>
      {s.email ? (
        <Words>Codes by email are on.</Words>
      ) : (
        <form className="grid gap-2" onSubmit={(e: FormEvent) => (e.preventDefault(), void run({ do: "resend", key, from }))}>
          <Words>Optional. With Resend, anyone may sign in by a code sent to their email. Add Resend to your project from the Vercel Marketplace, then paste its API key here.</Words>
          <Field label="Resend API key">{(id) => <input id={id} className={FIELD} type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" placeholder="re_" />}</Field>
          <Field label="Codes come from">{(id) => <input id={id} className={FIELD} value={from} onChange={(e) => setFrom(e.target.value)} placeholder="Lines <sign-in@your-domain.com>" />}</Field>
          <div>
            <Button type="submit" disabled={busy || !key || !from}>
              Keep these
            </Button>
          </div>
          {why ? <p role="alert" className="m-0 text-sm text-text">{why}</p> : null}
        </form>
      )}
    </Step>
  );
}

function AppStep({ s, door, again, doc }: { s: Full; door: SetupDoor; again: () => void; doc: Document }) {
  const { busy, why, run } = usePress(door, again);
  return (
    <Step n={2} title="Lines' GitHub App" done={Boolean(s.app)}>
      {s.app ? (
        <>
          <Line>
            Made{s.app.slug ? <> as <Tag>{s.app.slug}</Tag></> : null} for this Lines&apos; address. You install it on your repos at step 4.
          </Line>
        </>
      ) : (
        <>
          <Words>One press makes it in your GitHub, for this Lines&apos; address, with only what saving a rule needs. Its keys come back here, sealed.</Words>
          <div>
            <Button tone="primary" disabled={busy} onClick={() => void run({ do: "manifest" }, (b) => postManifest(doc, String(b["to"]), b["manifest"]))}>
              Make it on GitHub
            </Button>
          </div>
        </>
      )}
      {why ? <p role="alert" className="m-0 text-sm text-text">{why}</p> : null}
    </Step>
  );
}

function OwnerStep({ s, door, go }: { s: Full; door: SetupDoor; go: SetupGo }) {
  const { busy, why, run } = usePress(door, go.again);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const done = s.owner || s.locked;
  return (
    <Step n={3} title="You, the owner" done={done}>
      {done ? (
        <Words>{s.owner ? `You are this Lines' owner, as ${s.signedIn?.name ?? "yourself"}.` : "This Lines has an owner."}</Words>
      ) : s.signedIn ? (
        <>
          <Words>The first to press this becomes the owner: the one who accepts rules and signs their lines.</Words>
          <div>
            <Button tone="primary" disabled={busy} onClick={() => void run({ do: "claim" })}>
              Be this Lines&apos; owner
            </Button>
          </div>
        </>
      ) : (
        <>
          <Words>Sign in, by any way that is on. The first to sign in here becomes the owner.</Words>
          <Buttons>
            {s.ways.github ? <Button onClick={go.signIn.github}>Sign in with GitHub</Button> : null}
            {s.ways.google ? <Button onClick={go.signIn.google}>Sign in with Google</Button> : null}
          </Buttons>
          {s.ways.email && go.codes ? (
            <form
              className="grid gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                const codes = go.codes!;
                if (hasAt(name)) return setSaid(NAME_HAS_AT);
                if (!sent) {
                  const got = await codes.send(email, true);
                  return got.ok ? (setSent(true), setSaid(null)) : setSaid(got.why);
                }
                const got = await codes.enter(email, code, name);
                if (got.ok) go.again();
                else setSaid(got.why);
              }}
            >
              <Field label="Your name">{(id) => <input id={id} className={FIELD} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />}</Field>
              <Field label="Email">{(id) => <input id={id} className={FIELD} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />}</Field>
              {sent ? <Field label="The code">{(id) => <input id={id} className={`${FIELD} font-mono`} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" required />}</Field> : null}
              <div>
                <Button type="submit">{sent ? "Sign in" : "Email me a code"}</Button>
              </div>
              {said ? <p role="alert" className="m-0 text-sm text-text">{said}</p> : null}
            </form>
          ) : null}
          {!s.ways.github && !s.ways.google && !s.ways.email ? <Notice kind="warning">No way to sign in is on yet. Make the GitHub App above, or keep a Resend key, first.</Notice> : null}
        </>
      )}
      {why ? <p role="alert" className="m-0 text-sm text-text">{why}</p> : null}
    </Step>
  );
}

function ReposStep({ s, door, again }: { s: Full; door: SetupDoor; again: () => void }) {
  const [repos, setRepos] = useState<{ name: string; branch: string }[] | null>(null);
  const [rules, setRules] = useState("");
  const [brief, setBrief] = useState("");
  const { busy, why, run, setWhy } = usePress(door, again);
  const look = async () => {
    const got = await door.repos();
    if (!got.ok) return setWhy(got.why);
    const all = got.body.repos;
    const there = (name: string | null | undefined) => all.find((r) => r.name.toLowerCase() === (name ?? "").toLowerCase())?.name ?? null;
    setRepos(all);
    // This Lines' own, whose rules are the ones it runs, and no other: planning's answer in Nate's order of Dec 19, item 21. Rules that are
    // kept elsewhere already stay there. Where Vercel does not say which is its own, the owner does.
    setRules((elsewhere ? there(s.repos.rules) : own ? there(own) : there(s.repos.rules)) ?? "");
    setBrief(there(s.repos.brief) ?? (all.length === 1 ? (all[0]?.name ?? "") : ""));
  };
  const done = Boolean(s.repos.rules);
  const own = s.repos.own ?? null;
  const isOwn = (name: string) => own !== null && name.toLowerCase() === own.toLowerCase();
  const elsewhere = own && s.repos.rules && !isOwn(s.repos.rules) ? { kept: s.repos.rules, own } : null;
  return (
    <Step n={4} title="The repos" done={done}>
      {done ? (
        <Line>
          Rules are kept in <Tag>{s.repos.rules ?? ""}</Tag> and the Brief reads <Tag>{s.repos.brief ?? s.repos.rules ?? ""}</Tag>
        </Line>
      ) : null}
      {elsewhere ? <Notice kind="warning">{ifKeptElsewhere(elsewhere)}</Notice> : null}
      {!done ? (
        <>
          <Words>{installOn(own)} Then list them here, and pick. Keeping them writes config/owner.json where your rules are kept, naming you, in one commit by Lines&apos; App, as lines init does: only your yes counts there.</Words>
          {s.app?.installUrl ? (
            <div>
              <a className="text-sm underline" href={s.app.installUrl}>
                Install it on GitHub
              </a>
            </div>
          ) : null}
        </>
      ) : null}
      {repos ? (
        <form className="grid gap-2" onSubmit={(e) => (e.preventDefault(), void run({ do: "repo", rules, brief }, () => (setRepos(null), again())))}>
          {elsewhere ? null : own ? (
            rules ? (
              <p data-rules-at="" className="m-0 flex flex-wrap items-center gap-1 text-sm">
                Your rules are kept in <Tag>{rules}</Tag>
                {s.repos.branch ? (
                  <>
                    {" "}
                    on <Tag>{s.repos.branch}</Tag> It is this Lines&apos; own repo, and the branch that goes live.
                  </>
                ) : (
                  " It is this Lines' own repo."
                )}
              </p>
            ) : null
          ) : (
            <Field label="Where your rules are kept">{(id) => <select id={id} className={FIELD} value={rules} onChange={(e) => setRules(e.target.value)}>{rules ? null : <option value="">Pick a repo</option>}{repos.map((r) => <option key={r.name}>{r.name}</option>)}</select>}</Field>
          )}
          {own && !elsewhere && !rules ? (
            <Notice kind="warning">
              The App is not installed on {own}, this Lines&apos; own repo, and Lines runs only the rules kept there. {s.app?.installUrl ? <a className="underline" href={s.app.installUrl}>Install it there on GitHub</a> : "Install it there on GitHub"}, then list the repos again.
            </Notice>
          ) : null}
          <Field label="Whose issues the Brief reads">{(id) => <select id={id} className={FIELD} value={brief} onChange={(e) => setBrief(e.target.value)}>{brief ? null : <option value="">Pick a repo</option>}{repos.map((r) => <option key={r.name}>{r.name}</option>)}</select>}</Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" tone="primary" disabled={busy || !rules || !brief}>
              Keep these
            </Button>
            <Button disabled={busy} onClick={() => void look()}>
              List them again
            </Button>
          </div>
        </form>
      ) : (
        <div>
          <Button disabled={!s.app} onClick={() => void look()}>
            {done ? "Pick again" : "List the App's repos"}
          </Button>
        </div>
      )}
      {why ? <p role="alert" className="m-0 text-sm text-text">{why}</p> : null}
    </Step>
  );
}

/**
 * The time now, again every few seconds, and at once whenever `fresh` changes, as when a new code comes: so a code that ends says so,
 * even after a laptop sleeps, and a new one is never judged by the time the old one was.
 */
function useNow(fresh: unknown): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(t);
  }, [fresh]);
  return now;
}

type Claim = { code: string; say: string; until: string };

/**
 * The claim's code while it lasts, with the time it ends and New code beside it; once it ends, that it ran out, and New code. Nate's
 * order of Dec 17, part 2: "My copy 2 code ran out while I took my son to school." New code makes a fresh one and ends the old.
 */
function ClaimCode({ claim, busy, fresh }: { claim: Claim; busy: boolean; fresh: () => void }) {
  const now = useNow(claim.until);
  const at = clockOf(claim.until);
  const newCode = (
    <Button disabled={busy} onClick={fresh}>
      New code
    </Button>
  );
  return ended(claim.until, now) ? (
    <div role="status" data-claim="ended" className="flex flex-wrap items-center gap-2 text-sm text-text">
      <span>That code ran out at {at}. Make a new one, then type it in Slack.</span>
      {newCode}
    </div>
  ) : (
    <div role="status" data-claim="open" className="flex flex-wrap items-center gap-2 text-sm text-text">
      <span>{claim.say}</span> <Tag>{claim.code}</Tag> <span className="text-text-2">Good until {at}.</span>
      {newCode}
    </div>
  );
}

function SlackStep({ s, door, again }: { s: Full; door: SetupDoor; again: () => void }) {
  const [token, setToken] = useState("");
  const [secret, setSecret] = useState("");
  const [claim, setClaim] = useState<Claim | null>(null);
  const { busy, why, run } = usePress(door, again);
  const connected = s.slack.token && s.slack.secret;
  const makeCode = () => void run({ do: "slack-owner" }, (b) => setClaim({ code: String(b["code"]), say: String(b["say"]), until: String(b["until"]) }));
  return (
    <Step n={5} title="Slack, and the Brief's channel" done={connected && Boolean(s.slack.channel) && s.slackOwner}>
      {!connected ? (
        <form className="grid gap-2" onSubmit={(e) => (e.preventDefault(), void run({ do: "slack", token, secret }))}>
          <Words>Make the Slack app from this link, which fills in this Lines&apos; own address, and install it in your workspace. Then paste its bot token and signing secret.</Words>
          {s.slack.link ? (
            <div>
              <a className="text-sm underline" href={s.slack.link} target="_blank" rel="noreferrer">
                Make the Slack app
              </a>
            </div>
          ) : null}
          <Field label="Bot token, from OAuth & Permissions">{(id) => <input id={id} className={FIELD} type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" placeholder="xoxb-" />}</Field>
          <Field label="Signing secret, from Basic Information">{(id) => <input id={id} className={FIELD} type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="off" />}</Field>
          <Words>For now Slack says &ldquo;Your URL didn&apos;t respond.&rdquo; That is expected until you keep these.</Words>
          <div>
            <Button type="submit" tone="primary" disabled={busy || !token || !secret}>
              Keep these
            </Button>
          </div>
        </form>
      ) : (
        <>
          {s.slack.channel ? (
            <Line>
              The Brief posts in <Tag>{s.slack.channel}</Tag>
            </Line>
          ) : (
            // C12, breaks 1 to 3, planning's call: no channel list, since the app asks for no scope to read one. The channel where the
            // owner types the claim's code becomes the Brief's, and the Brief keeps its id. First, the press Slack waits for.
            <ol className="m-0 grid max-w-[46ch] list-decimal gap-1 pl-5 text-text-2" data-slack-steps>
              <li>One more press in Slack. On the app&apos;s page, open Event Subscriptions and press Retry beside the Request URL. Until then, Slack sends Lines nothing.</li>
              <li>In the channel where the Brief should post, type /invite @Lines.</li>
              <li>Press Tell the Brief it is you, and type @Lines and the 6 digits in that same channel. That channel becomes the Brief&apos;s.</li>
            </ol>
          )}
          {s.slack.channel ? (
            <label className="flex items-center gap-2 text-sm text-text-2">
              <input type="checkbox" className="accent-text" checked={s.morning.on} disabled={busy} onChange={(e) => void run({ do: "morning", on: e.target.checked })} />
              Post the Brief at 8 each weekday, {s.morning.zone === "UTC" ? "UTC. For your own zone, set LINES_ZONE on Vercel, and redeploy" : s.morning.zone}
            </label>
          ) : null}
          {!s.slackOwner ? (
            claim ? (
              <ClaimCode claim={claim} busy={busy} fresh={makeCode} />
            ) : (
              <div>
                <Button disabled={busy} onClick={makeCode}>
                  Tell the Brief it is you
                </Button>
              </div>
            )
          ) : null}
        </>
      )}
      {why ? <p role="alert" className="m-0 text-sm text-text">{why}</p> : null}
    </Step>
  );
}

export function SetupPage({ door, go, trouble }: { door: SetupDoor; go: SetupGo; trouble?: string | null }) {
  const [s, setS] = useState<SetupState | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  const look = useCallback(async () => {
    const got = await door.state();
    if (got.ok) setS(got.body);
    else setWhy(got.why);
  }, [door]);
  useEffect(() => void look(), [look]);
  const again = () => void look();
  if (!s) return <Alone title="Set up Lines">{why ? <Notice kind="warning">{why}</Notice> : <Words>Looking…</Words>}</Alone>;
  if (!isFull(s)) {
    if (s.locked)
      return (
        <Alone title="This Lines already has its owner">
          <span data-locked="" />
        </Alone>
      );
    return (
      <Alone title="Set up Lines">
        <Words>Type the setup code you made up when you deployed this Lines. It is LINES_SETUP_CODE, in your project on Vercel.</Words>
        <CodeStep door={door} again={again} />
      </Alone>
    );
  }
  return (
    <Alone title="Set up Lines">
      <div data-setup="" className="grid w-full justify-items-center gap-4">
        {trouble === "state" ? <Notice kind="warning">That way back from GitHub did not begin on this page, so nothing was kept. Make the App again.</Notice> : null}
        {trouble === "github" ? <Notice kind="warning">GitHub did not give the App&apos;s keys, so nothing was kept. If you see the App in your GitHub settings, delete it, and make it again.</Notice> : null}
        {s.secretMade ? <p className="m-0 max-w-[34rem] text-left text-sm text-text-2">{SECRET_WORDS}</p> : null}
        <EmailStep s={s} door={door} again={again} />
        <AppStep s={s} door={door} again={again} doc={go.doc} />
        <OwnerStep s={s} door={door} go={{ ...go, again }} />
        {s.owner ? (
          <>
            <ReposStep s={s} door={door} again={again} />
            <SlackStep s={s} door={door} again={again} />
            <Buttons>
              <Button tone="primary" onClick={() => go.to("/admin.html?layout=canvas")}>
                Open Lines
              </Button>
            </Buttons>
          </>
        ) : null}
      </div>
    </Alone>
  );
}
