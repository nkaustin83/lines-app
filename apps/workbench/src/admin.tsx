// The workbench on the web, for a person who is signed in and let in: the rules, the chat, and, for an admin, every press saved in
// the rules' own repo on GitHub. Anyone else meets the page to sign in on, the one to wait on, or the one that turns them away.
// The server holds all of it: server/hosted.ts and server/sign-in.ts answer no one who may not, so this page alone does nothing.
// It holds no way to a model but this Lines' own chat route, no folder, and no lab: scripts/check-hosted.mjs.
import { sameSigner } from "@eve-lines/shapes";
import { thinkingPort } from "@wxbase/seam";

import { NoAnswer, showAlone, SignIn, TurnedAway, Waiting } from "./hosted/alone.tsx";
import { AppKeyBox } from "./hosted/app-key.tsx";
import { appKeyDoor } from "./hosted/app-key-door.ts";
import { AccountPanel } from "./hosted/account.tsx";
import { ApplicationsPanel } from "./hosted/applications.tsx";
import { applicationsDoor } from "./hosted/applications-door.ts";
import { AllowPage, allowTitle, asksToAllow } from "./hosted/allow.tsx";
import { isOwnAuthorize } from "../server/agent-gate.ts";
import { drafterOf } from "../server/names.ts";
import { followingStore, FORGOTTEN_HERE, keptDoor } from "./hosted/kept-store.ts";
import { talkDoor } from "./hosted/talk-door.ts";
import { codeDoor } from "./hosted/code-door.ts";
import { CHAT_UNREAD, chatThink, shownInPane } from "./hosted/chat.ts";
import { AT, hostedPlace, inbox, madeBy, outbox, signsOut, whoIsIn } from "./hosted/hosted-place.ts";
import { notRead } from "./hosted/not-read.ts";
import { peopleDoor, waitingIn } from "./hosted/people-door.ts";
import { runsRead } from "./hosted/runs-read.ts";
import { shellReader } from "./hosted/shell-now.ts";
import { asksToJoin, feedOf, glanceOf, needViews } from "./seam/needs.ts";
import { draftStep, type RunBook, runBook, yesStep } from "./seam/runs.ts";
import { PeopleList } from "./hosted/people.tsx";
import { mountWorkbench, seamOver } from "./mount.tsx";
import { carryOver, forgetOlder } from "./own-keys.ts";
import { pageOwner } from "./owner-forms.ts";
import { waysDoor } from "./hosted/ways-door.ts";
import { owners } from "./page.ts";
import type { Bodies } from "./shell/frame.tsx";
import type { Here } from "./shell/rail-foot.tsx";
import { opensOnRules } from "./shell/first-place.ts";
import type { ShellNow } from "./seam/needs.ts";
import { settingsPages } from "./shell/settings-pages.ts";
import { builtAt, rulesetFiles } from "./rules/rule-files.ts";
import { rulesDoor } from "./ruleset/rules-door.ts";
import { whereOf } from "./ruleset/ruleset.ts";
import { signAsked, signAt } from "./ruleset/sign-at.ts";
import type { Looking } from "./who.ts";

const get: typeof fetch = (...a) => fetch(...a);
/** The chat's own words, door 17, taken at 0.6.6. A phone shows the same, so they name no key. */
const CHAT_WORDS = { title: "Chat with eve", prompt: "Ask eve what is going on in your rules, or ask it to draft one. A draft lands in Rules, and only the owner accepts it." };
const go = (to: string) => location.assign(to);
const home = () => go("/");
const create = () => go(AT.create);
// An agent's sign-in sends a person here to sign in first, with the way back to its own authorize request: kept for this tab, across
// whichever way they sign in, and followed once they are in. Only to this copy's own authorize path: agent-gate.ts.
const THEN = "lines.agent-then";
const asked = new URLSearchParams(location.search).get("then");
const toSign = signAt(sessionStorage);
if (asked !== null && isOwnAuthorize(asked, location.origin)) {
  sessionStorage.setItem(THEN, asked);
  toSign.drop();
}
// An address that opens a rule at its sign box, by the orchestrator's word of Dec 20: kept for this tab across a sign-in, as the agent's
// way back is, and taken out of the address, so no reload and no place the person goes to opens it again.
const opensAt = signAsked(location.search);
if (opensAt !== null) {
  sessionStorage.removeItem(THEN);
  toSign.keep(opensAt);
  history.replaceState(history.state, "", location.pathname);
}
const { unsaid, setUp, ways, handle, name = handle ?? "", github = null, role, by, running, cameAs, toSet } = await whoIsIn(get);
const backTo = role && role !== "waiting" ? sessionStorage.getItem(THEN) : null;

if (unsaid !== undefined) {
  showAlone("No answer yet", <NoAnswer unsaid={unsaid} again={() => location.reload()} />);
} else if (!handle || !role) {
  const asked = new URLSearchParams(location.search);
  // With GitHub alone, Create an account goes straight there; with more ways, to this page, asking how.
  const onlyGitHub = ways.github && !ways.google && !ways.email;
  const createHere = () => (onlyGitHub ? create() : go("/admin.html?create"));
  const signIn = { in: () => go(AT.in), google: () => go(AT.google), create, createGoogle: () => go(AT.createGoogle), home, done: go };
  if (asked.has("refused")) showAlone("Ask the owner", <TurnedAway cameAs={cameAs ?? null} more={!onlyGitHub} go={{ create: createHere, another: () => go(AT.another), home }} />);
  else showAlone(asked.has("create") ? "Create an account" : "Sign in to Lines", <SignIn setUp={setUp} ways={ways} codes={codeDoor(get)} creating={asked.has("create")} go={signIn} />);
} else if (role === "waiting") {
  showAlone("Your account waits", <Waiting handle={name} toSet={toSet} go={{ look: () => location.reload(), out: signsOut(get, go) }} />);
} else if (backTo !== null && isOwnAuthorize(backTo, location.origin)) {
  // Signed in: back to the agent's own request, once.
  sessionStorage.removeItem(THEN);
  location.assign(backTo);
} else if (asksToAllow(location.search)) {
  // The sign-in server asks this person to allow an agent: the Allow page alone, every time.
  showAlone(allowTitle(location.search), <AllowPage get={get} search={location.search} go={go} who={name} owner={role === "owner"} />);
} else {
  // Known by their own handle. Only the owner's is the owner's, and only the owner accepts. The owner is config/owner.json's, by
  // either form, matched as the server's roleOf matches it; and one the server says is the owner, as the setup page kept them
  // (LINES_OWNER_ACCOUNT), is the owner here too, before a redeploy carries owner.json: C12 break 7.
  const { forms, owner, me: id } = pageOwner({ owners, handle, role });
  const me: Looking = { kind: "person", id, name };
  // Before anything here reads what this browser keeps for them.
  for (const store of [localStorage, sessionStorage]) carryOver(store, id);
  const people = role === "owner" ? peopleDoor(get) : null;
  const more = () => (role === "member" ? [{ about: "What you may do here", words: "member" }] : []);
  // Lines' runs, for the Work pane, the Run layout and Current work: planning's shell order, Part 3. Each yes saved here is one.
  let runs: RunBook | null = null;
  let steps = 0;
  // Known once the rules are read, below.
  let runsWhenAsked = (_rule: string): boolean | null => null;
  // Races, and the signing of their lines: Nate passed the walk, Dec 11, "2. Done."
  const host = hostedPlace({ mine: role === "owner", fetch: get, go, running: running ?? null, races: true, more, ran: (y) => runs?.note(yesStep(++steps, y.rule, y.said, y)), ...(role === "member" ? { built: { files: rulesetFiles, at: builtAt } } : {}) });
  const races = host.race;
  runs = runBook({ mine: role === "owner", ...runsRead(races, get), asked: (rule) => runsWhenAsked(rule) });
  // A race begun here goes into the book as it starts, so the pane and Current work follow it live.
  if (races) {
    const run = races.run.bind(races);
    races.run = (want, how) => (setTimeout(() => void runs?.refresh(), 300), run(want, how));
  }
  // A draft goes to the owner by Send to owner, and the owner's Rules shows what was sent: the orchestrator's call, Dec 11, B.
  const sent = role === "owner" ? { inbox: inbox(get) } : { outbox: outbox(get) };
  const door = rulesDoor({ me, owner, owners: forms, store: localStorage, host, drafter: drafterOf({ handle, github, name }), standing: role, raced: { rules: () => runs?.raced() ?? [], watch: (f) => runs?.watch(f) }, ...sent });
  // A rule to sign is in Rules, so the page opens there, and Rules is told of it once.
  let sign = toSign.take();
  if (sign !== null) opensOnRules(window, true);
  door.toSign = () => {
    const once = sign;
    sign = null;
    return once;
  };
  runsWhenAsked = (rule) => {
    const now = door.rulesNow();
    if (!now) return null;
    const { items, brief } = now;
    const i = items.find((x) => x.rule.id === rule);
    return i !== undefined && whereOf(i.labels, brief) === "asked";
  };
  // What a race's lines would do is said once the rules have been read.
  void door.everRead?.().then(() => runs?.refresh());
  // What this person keeps follows them, shell Part 5: read once before the mount reads it, and never waited on past 3 seconds.
  const kept = followingStore(localStorage, id, keptDoor(get));
  await Promise.race([kept.start(), new Promise((r) => setTimeout(r, 3000))]);
  addEventListener("pagehide", () => void kept.flush());
  const forget = async () => {
    const why = await kept.forget();
    if (why === null) forgetOlder(localStorage, id, FORGOTTEN_HERE);
    return why;
  };
  // Settings' own pages: Integrations for everyone who is let in, with the ways in and the applications, Phases J and K, and People for the
  // owner. Nate's words, Dec 19. One who comes back from adding a way comes back to Integrations, and it says so once.
  const back = new URL(location.href);
  const came = back.searchParams.get("added");
  const added = came === "github" || came === "google" ? came : null;
  if (came !== null) {
    back.searchParams.delete("added");
    if (added) back.searchParams.set("settings", "integrations");
    history.replaceState(history.state, "", back);
  }
  const pages = settingsPages(window, role === "owner" ? ["integrations", "people"] : ["integrations"]);
  const here: Here = {
    name,
    under: madeBy(by),
    out: signsOut(get, go),
    ...(people ? { waiting: { now: () => waitingIn(people.now()).length, listen: people.listen } } : {}),
  };
  const bodies: Bodies = {
    integrations: (<><AccountPanel me={{ name, role }} ways={waysDoor(get)} came={added} go={{ to: go, again: () => location.reload() }} forget={forget} /><ApplicationsPanel door={applicationsDoor(get)} origin={location.origin} owner={role === "owner"} /></>),
    ...(people ? { people: (<><PeopleList door={people} /><AppKeyBox door={appKeyDoor(get)} /></>) } : {}),
  };
  if (people) {
    void people.refresh();
    addEventListener("focus", () => void people.refresh());
  }
  // Needs you and At a glance, by Nate's shell order, Dec 16: what waits on the owner, and figures read from what Lines keeps.
  const shell = shellReader({ owner: role === "owner", ownerId: me.id, people, inbox: "inbox" in sent ? sent.inbox : null, race: host.race, rules: () => door.now().items, rulesRead: async () => (await door.settled?.()) ?? true, get });
  // The Brief says what could not be read.
  const unread = notRead();
  // Each rule's comments, and who they may name, from People: shell Part 6. Never waited on past 3 seconds.
  const talk = talkDoor(get);
  // This person is in the list as the page knows them, so the base leaves them out of whom they may name.
  const whoToName = async () => (await talk.people()).map((p) => (sameSigner(p.id, id) ? { ...p, id } : p));
  const needs = {
    read: shell,
    feed: (now: ShellNow) => (unread.heard(now), feedOf(now)),
    glance: glanceOf,
    views: needViews,
  };
  const seam = seamOver(door, owner, role === "member" ? null : "on GitHub", needs, runs, talk);
  // eve is a generative model, so anything it would do waits for a yes. It drafts, and answers in words.
  const plug = thinkingPort(seam, chatThink({ fetch: get, door, mine: role === "owner", shown: shownInPane(document), ran: (d) => runs?.note(draftStep(++steps, d.rule, d.changed, role === "owner", undefined, me.name || undefined)) }), { plug: "eve", generated: true, unread: CHAT_UNREAD });
  mountWorkbench({
    door, seam, plug, me, chat: CHAT_WORDS, runs,
    store: kept,
    unread,
    people: whoToName,
    shell: { here, pages, bodies, asksToJoin },
  });
}
