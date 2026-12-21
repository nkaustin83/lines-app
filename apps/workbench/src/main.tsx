// The workbench's front page: Lines on the base's mount, from the base's read-only copy at release 0.6.5. Release 0.3.0's
// note: "Replace the app's hand wiring with AppMount." At 0.6.5 by Nate's pick, Dec 9, on planning's card "Does keeping
// Workbench in sync with WX mean taking WX 0.6.5 now?": "Yes, take WX 0.6.5 now". Each later release comes on Nate's yes:
// config/base-pin.json.
import { folderRepo } from "@eve-lines/rules/folder";
import { thinkingPort } from "@wxbase/seam";

import { EVE_FAILED, EVE_UNREAD, eveDrafts } from "./agent/eve-plug.ts";
import { byHand, draftedBy } from "../server/names.ts";
import { mountWorkbench, seamOver } from "./mount.tsx";
import { me, owner, owners } from "./page.ts";
import { rulesetFiles } from "./rules/rule-files.ts";
import { browserFolder } from "./ruleset/browser-folder.ts";
import { rulesThink } from "./ruleset/dock.ts";
import { placeOf } from "./ruleset/folder.ts";
import { ownPlace } from "./ruleset/place.ts";
import { readRuleset } from "./ruleset/read.ts";
import { readOnlyDoor } from "./ruleset/read-only-door.ts";
import { type RulesDoor, rulesDoor } from "./ruleset/rules-door.ts";
import { moveSettings } from "./settings-move.ts";
import { opensOnRules } from "./shell/first-place.ts";
import type { Here } from "./shell/rail-foot.tsx";

const signIn = () => location.assign("/admin.html");
// Rules: every rule in one place, read live from the owner's Lines folder once they grant it, and as the page was built
// until then. Only for the owner, on their own machine, does it take the folder, or change a rule. For a visitor it only reads, and
// a built page leaves out the code that writes: import.meta.env.DEV comes first, so the build drops that whole side.
const built = await readRuleset(rulesetFiles, null, owners);
const door: RulesDoor =
  import.meta.env.DEV && me.id === owner
    ? rulesDoor({ built, me, owner, store: localStorage, folder: browserFolder(), placeOf: (dir) => placeOf(dir, (own) => ownPlace(folderRepo(own), owner)), drafter: draftedBy(byHand(me.name)) })
    : readOnlyDoor({ built, owner, store: localStorage, person: me.id, signIn });
const seam = seamOver(door, owner, "in your Lines folder");

// wb-eve, the drafting agent, on Nate's machine only: "The hosted page has no route that starts a model call." Plugged in
// only in development, through Vite's dev server to eve's on this machine. Its draft lands in Rules, and covers no other
// place. A visitor's dock has no agent, and says so in words, by Nate's notes on judge-browser, Dec 8, and by code alone:
// scripts/check-hosted.mjs fails a build that reaches eve. Lines' own words, since the base's name its demo's actions, door 16.
const NO_AGENT = "No agent is plugged in here. This page shows Lines' rules, to read.";
const plug = import.meta.env.DEV && me.id === owner
  ? thinkingPort(seam, rulesThink({ eve: eveDrafts(location.origin), drafts: () => door.now().items.filter((i) => i.state === "draft"), start: (rule, advice) => void door.start(rule, undefined, advice), eveSays: false }), { plug: "eve", generated: true, unread: EVE_UNREAD, failed: EVE_FAILED })
  : thinkingPort(seam, async () => ({ says: NO_AGENT }), { plug: "lines", generated: false, unread: NO_AGENT });

// Picks kept while Lines kept its own settings move to the mount's key once.
moveSettings(localStorage, me.id);
// A visitor's page has no chat: no agent answers there, and nothing a visitor does may cost money. Door 17, taken at 0.6.6 by
// Nate's word: "My word: Lines takes WX 0.6.6."
// The rail's foot: a visitor may sign in from it, and on one's own computer there is no account to sign out of.
const here: Here =
  import.meta.env.DEV && me.id === owner
    ? { name: me.name, under: "On your own computer. There is no account here." }
    : { name: me.name, under: "Not signed in.", signIn };
// A visitor opens on Rules, where there is something to read. On one's own computer it opens where it did.
if (here.signIn) opensOnRules(window);
mountWorkbench({ door, seam, plug, me, chat: import.meta.env.DEV && me.id === owner ? undefined : false, shell: { here } });
