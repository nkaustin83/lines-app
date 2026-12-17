// What the workbench's page and the lab's share: Lines' look, put on the page, the mark, the one person who accepts, who is
// looking, and where a person not seen yet starts.
import type { Settings } from "@wxbase/shell";
import { lookSet, tokensCss } from "@wxbase/tokens";
import "@wxbase/tokens/fonts.css";

import config from "../../../config/owner.json" with { type: "json" };
import mark from "./brand/lines-mark-small-currentcolor.svg";
import linesLook from "./looks/lines-geist.json";
import { ownerFormsOf } from "./owner-forms.ts";
import { whoIsLooking } from "./who.ts";
import "./workbench.css";

// Lines' look, through the base's theme door: Geist for words, Geist Mono for numbers, black, white, and grey.
// lookSet throws, in plain words, on a look that fails the base's check. scripts/check-look.mjs checks it before a build.
//
// Settings offers Lines' own look alone. The base brings one named for another of Nate's apps, hidden by planning's call, Dec 11,
// on WX's wxbase-names; and its plain one sets IBM Plex, where Lines' pages use Geist and Geist Mono alone: the orchestrator's
// order of Dec 11, from the engine's look check. Named here, so one that comes with a later base is not offered by itself.
// browser/looks.spec.ts.
const OFFERED = [linesLook.id];
export const looks = lookSet([linesLook]).filter((l) => OFFERED.includes(l.id));

// The token sheet goes on the page before the first render, so nothing repaints after it.
const tokens = document.createElement("style");
tokens.id = "wx-tokens";
tokens.textContent = tokensCss(looks);
document.head.prepend(tokens);

// Nate's small mark, three traces, from his brand set 1.1. Imported, by the base's 0.2.2 note, so the build makes a data
// address and the rail draws it at the screen's own pixels. Moved here unchanged: apps/workbench/public/brand/SHA256SUMS.txt holds its hash.
export const MARK = mark;

// The one person who accepts, by config/owner.json: by their GitHub handle, their Lines account, or both, C12 break 7. And who is
// looking now: the owner on their own machine, and a visitor anywhere else, who.ts.
export const owners = ownerFormsOf(config as { github?: unknown; lines?: unknown });
export const owner = owners[0] ?? "";
export const me = whoIsLooking({ dev: import.meta.env.DEV, host: location.hostname, owner });

// A person the mount has not seen starts in Lines' look, and follows their system's light and dark, by Nate's ruling, Dec 8:
// "Light and dark: follow the person's system, as built." Door 8, taken at 0.6.0: the mount keeps each person's picks again,
// and a pick in Settings wins over the system's. Picks kept while Lines kept its own settings move to the mount's key once.
export const defaults: Partial<Settings> = { look: linesLook.id, mode: "system" };
