// The workbench on the web, for an admin who is signed in: their rules, read from their own repo on GitHub, and every press saved
// there. Anyone else meets the page to sign in on, or the one that turns them away. The server holds all of it:
// server/hosted.ts answers no one who is not signed in, so this page alone does nothing.
// It holds no way to a model, no folder, and no lab: scripts/check-hosted.mjs.
import { thinkingPort } from "@wxbase/seam";

import { showAlone, SignIn, TurnedAway } from "./hosted/alone.tsx";
import { AT, hostedPlace, whoIsIn } from "./hosted/hosted-place.ts";
import { mountWorkbench, seamOver } from "./mount.tsx";
import { owner } from "./page.ts";
import { rulesetFiles } from "./rules/rule-files.ts";
import { readRuleset, sameHandle } from "./ruleset/read.ts";
import { rulesDoor } from "./ruleset/rules-door.ts";
import type { Looking } from "./who.ts";

const get: typeof fetch = (...a) => fetch(...a);
const go = (to: string) => location.assign(to);
const home = () => go("/");
const { setUp, handle, running, cameAs } = await whoIsIn(get);

if (!handle) {
  if (new URLSearchParams(location.search).has("refused")) showAlone("Ask the owner", <TurnedAway cameAs={cameAs ?? null} go={{ another: () => go(AT.another), home }} />);
  else showAlone("Sign in to Lines", <SignIn setUp={setUp} go={{ in: () => go(AT.in), home }} />);
} else {
  // An admin by their own handle. Only the owner's is the owner's, and only the owner accepts.
  const me: Looking = { kind: "person", id: sameHandle(handle, owner) ? owner : handle, name: handle };
  const built = await readRuleset(rulesetFiles, null, owner);
  // Races, and the signing of their lines: Nate passed the walk, Dec 11, "2. Done."
  const host = hostedPlace({ handle, fetch: get, go, running: running ?? null, races: true });
  const door = rulesDoor({ built, me, owner, store: localStorage, host, drafter: `${handle}, by hand` });
  const seam = seamOver(door, owner, "on GitHub");
  const NO_AGENT = "No agent is plugged in here.";
  mountWorkbench({ door, seam, plug: thinkingPort(seam, async () => ({ says: NO_AGENT }), { plug: "lines", generated: false, unread: NO_AGENT }), me });
}
