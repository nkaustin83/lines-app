// The walk: the hosted workbench, to click through, from a visitor's first look to a signed line and the deploy that follows.
// It is the real page over stand-ins, stand-ins.ts, with a card that says what to press next. For Nate's eye: scripts/review.mjs.
import { Button } from "@wxbase/ui";
import { thinkingPort } from "@wxbase/seam";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import { emptyRule } from "../src/drafts/rule-draft.ts";
import { showAlone, SignIn, TurnedAway } from "../src/hosted/alone.tsx";
import { AT, hostedPlace } from "../src/hosted/hosted-place.ts";
import { mountWorkbench, seamOver } from "../src/mount.tsx";
import { MARK, owner } from "../src/page.ts";
import { rulesetFiles } from "../src/rules/rule-files.ts";
import { readRuleset } from "../src/ruleset/read.ts";
import { readOnlyDoor } from "../src/ruleset/read-only-door.ts";
import { rulesDoor } from "../src/ruleset/rules-door.ts";
import { VISITOR } from "../src/who.ts";
import { ask, now, type Now, signInAs, startOver } from "./stand-ins.ts";

type Screen = "visitor" | "sign-in" | "github" | "refused" | "admin";
const SCREEN = "lines-walk-screen";
const screen = (sessionStorage.getItem(SCREEN) ?? "visitor") as Screen;
const show = (to: Screen) => {
  sessionStorage.setItem(SCREEN, to);
  location.reload();
};
const go = (to: string) => show(to === AT.in || to === AT.another ? "github" : to === "/" ? "visitor" : "sign-in");

/** The rule the walk writes for him, so there is nothing to type. */
const RULE = { ...emptyRule(`${owner}, by hand`), id: "needs-a-repro", question: "Pick whether this GitHub issue says how to see the problem.", options: [{ id: "has-steps", sentence: "It gives steps, code, or a link that shows the problem." }, { id: "needs-steps", sentence: "It describes a problem, and no way to see it." }], undo: true };
const LABELS = { project: "eve", workflow: "new-issues", type: "flag", tags: ["triage"] };

const STEPS: { words: string; hint: string; done: (n: Now) => boolean }[] = [
  { words: "Read the rules as a visitor", hint: "Press Sign in, above the rules.", done: () => screen !== "visitor" || now(RULE.id).who !== null },
  { words: "Sign in with GitHub", hint: "Press Sign in with GitHub, and sign in as yourself. Try mallory first, to see someone refused.", done: (n) => n.who !== null },
  { words: "Convert a rule", hint: `Find ${RULE.id}, a draft made for you, and press Convert.`, done: (n) => n.accepted },
  { words: "Race models on it", hint: `Press Race on ${RULE.id}. Pick a model or two, see the cost, then press Race.`, done: (n) => n.raced },
  { words: "Sign its lines", hint: `Press Sign these lines, and type ${RULE.id}.`, done: (n) => n.signed },
  { words: "See the commit", hint: "Press the GitHub address in the green box.", done: () => sessionStorage.getItem("lines-walk-commit") !== null },
  { words: "Watch it go live", hint: "The bar at the top of Rules says when Vercel has it live.", done: (n) => n.signed && n.live },
];

/** What to press next: a strip above the page, so it never covers a button. */
function Guide() {
  const [at, setAt] = useState(() => now(RULE.id));
  const [commit, setCommit] = useState<string | null>(null);
  useEffect(() => {
    const every = setInterval(() => setAt(now(RULE.id)), 500);
    const press = (e: MouseEvent) => {
      const link = e.composedPath().find((n): n is HTMLAnchorElement => n instanceof HTMLAnchorElement && n.href.startsWith("https://github.com/"));
      if (!link) return;
      e.preventDefault();
      sessionStorage.setItem("lines-walk-commit", "seen");
      setCommit(link.href);
    };
    addEventListener("click", press, true);
    return () => {
      clearInterval(every);
      removeEventListener("click", press, true);
    };
  }, []);
  const next = STEPS.findIndex((s) => !s.done(at));
  return (
    <>
      {commit ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
          <div role="dialog" aria-label="The commit" className="grid w-full max-w-[36rem] gap-3 rounded-lg border border-border-2 bg-bg p-5 text-text">
            <p className="m-0 text-xs text-text-2">A stand-in for GitHub. On the web, this is the commit in your own repo.</p>
            <h2 className="m-0 text-lg font-label wrap-anywhere">{at.commits[0]?.message ?? "The commit"}</h2>
            <p className="m-0 font-data text-xs text-text-2 wrap-anywhere">{commit}</p>
            <div>
              <Button tone="primary" onClick={() => setCommit(null)}>
                Back to Lines
              </Button>
            </div>
          </div>
        </div>
      ) : null}
      <section aria-label="The walk" className="grid gap-1 border-b border-text bg-bg px-4 py-2 text-sm text-text">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <strong>{next < 0 ? "That is all of it" : `Step ${next + 1} of ${STEPS.length}`}</strong>
          <span className="min-w-0 flex-1">{next < 0 ? "Press Start over to walk it again." : STEPS[next]?.hint}</span>
          <span className="text-xs text-text-2">Nothing here is real, and no model is called.</span>
          <Button
            onClick={() => {
              startOver();
              show("visitor");
            }}
          >
            Start over
          </Button>
        </div>
        <ol className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs">
          {STEPS.map((s, i) => (
            <li key={s.words} aria-current={i === next ? "step" : undefined} className={i === next ? "font-label" : "text-text-2"}>
              <span aria-hidden="true">{s.done(at) ? "✓" : i + 1} </span>
              {s.words}
              {s.done(at) ? <span className="sr-only">, done</span> : null}
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

/** GitHub's own page, stood in for. */
function GitHubs() {
  return (
    <main className="mx-auto grid w-full max-w-[30rem] gap-4 px-4 pt-[18vh] text-text">
          <p className="m-0 text-xs text-text-2">A stand-in for GitHub's own page</p>
          <h1 className="m-0 text-xl">
            <img src={MARK} alt="" className="mr-2 inline size-6 align-middle" />
            Sign in to Lines with GitHub
          </h1>
          <p className="m-0 text-text-2">Who is signing in?</p>
          <div className="flex flex-wrap gap-2">
            <Button tone="primary" onClick={() => show(signInAs(owner) === "in" ? "admin" : "refused")}>
              {owner}, the owner
            </Button>
            <Button onClick={() => show(signInAs("mallory") === "in" ? "admin" : "refused")}>mallory, who is not on the list</Button>
          </div>
    </main>
  );
}

// Rules, opened at once.
if (!location.search) location.replace(`${location.pathname}?layout=canvas`);
const mountGuide = () => {
  const el = document.createElement("div");
  document.body.prepend(el);
  // The base's page is as tall as the window. Here it is as tall as what the strip leaves.
  const css = document.createElement("style");
  css.textContent = "body{display:flex;flex-direction:column;height:100dvh;margin:0}#root{flex:1;min-height:0;overflow:auto}#root>[data-wx-page]{height:100%}";
  document.head.append(css);
  createRoot(el).render(
    <StrictMode>
      <Guide />
    </StrictMode>,
  );
};

if (screen === "github") showAlone("GitHub", <GitHubs />);
else if (screen === "refused") showAlone("Ask the owner", <TurnedAway cameAs="mallory" go={{ create: () => show("github"), another: () => show("github"), home: () => show("visitor") }} />);
else if (screen === "sign-in") showAlone("Sign in to Lines", <SignIn setUp ways={{ github: true, google: false, email: false }} go={{ in: () => show("github"), google: () => show("github"), create: () => show("github"), createGoogle: () => show("github"), home: () => show("visitor"), done: () => show("visitor") }} />);
else {
  const built = await readRuleset(rulesetFiles, null, owner);
  const signedIn = screen === "admin" && now(RULE.id).who === owner;
  const me = signedIn ? { kind: "person" as const, id: owner, name: owner } : VISITOR;
  // Its own store, so nothing of his own drafts in this browser is read or changed.
  const store = { getItem: (k: string) => sessionStorage.getItem(`lines-walk:${k}`), setItem: (k: string, v: string) => sessionStorage.setItem(`lines-walk:${k}`, v) };
  const door = signedIn
    ? rulesDoor({ built, me, owner, store, host: hostedPlace({ mine: true, fetch: ask, go, races: true, wait: () => new Promise((r) => setTimeout(r, 2000)) }), drafter: `${owner}, by hand` })
    : readOnlyDoor({ built, owner, store, person: me.id, signIn: () => show("sign-in") });
  if (signedIn && !sessionStorage.getItem("lines-walk-draft")) {
    sessionStorage.setItem("lines-walk-draft", "made");
    door.start(RULE, LABELS);
  }
  const seam = seamOver(door, owner, "on GitHub");
  const plug = thinkingPort(seam, async () => ({ says: "No agent is plugged in here." }), { plug: "lines", generated: false, unread: "No agent is plugged in here." });
  const here = signedIn ? { name: owner, under: `GitHub: ${owner}`, out: async () => (go("/"), null) } : { name: me.name, under: "Not signed in.", signIn: () => show("sign-in") };
  mountWorkbench({ door, seam, plug, me, shell: { here } });
}
mountGuide();
