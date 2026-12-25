// The lab: parts of Lines to look at before the workbench uses them. Nate's answers, Dec 8 and 9: a new part "is built in
// the lab first. Show me there before the workbench uses it." and "Lines may build its own parts where needed and justified,
// and I see each one in the lab before the workbench uses it." It is served only by pnpm lab, at /lab.html: a build makes
// the workbench's page alone, and scripts/check-hosted.mjs fails one that holds the lab.
import { thinkingPort } from "@wxbase/seam";
import { AppMount, type MountPlace, plantFromUrl, ShellPage } from "@wxbase/shell";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { EVE_FAILED, EVE_UNREAD, eveDrafts } from "../agent/eve-plug.ts";
import { defaults, looks, MARK, me, owner, owners } from "../page.ts";
import { rulesetFiles, rulesRead } from "../rules/rule-files.ts";
import { rulesThink } from "../ruleset/dock.ts";
import { inFloat } from "../ruleset/in-float.ts";
import { readRuleset } from "../ruleset/read.ts";
import { rulesetSurface } from "../ruleset/ruleset-view.tsx";
import { linesSeam } from "../seam/lines-seam.ts";
import { labDoor } from "./lab-door.ts";
import { LAB_LABELS } from "./lab-rules.ts";

// Only the four rules Lines began with, so a rule Nate converts changes nothing here.
const built = await readRuleset(rulesetFiles, null, owners);
const door = labDoor({ read: rulesRead.rules.filter((r) => r.folder in LAB_LABELS), signed: built.signed, fileLines: built.fileLines, store: sessionStorage, me, owner, drafter: `${me.name}, by hand` });
// Lines' own seam. A rule's float reads what the lab's Rules shows.
const seam = linesSeam({ owner, rules: () => ({ rules: door.rules(), readAt: rulesRead.readAt, how: "in the lab", more: inFloat(door.now().items, door.may, door.now().briefOf), mine: door.may("sign") }) });

// The dock drafts with eve, as in the workbench, and its draft lands in Rules. One draft costs about a twentieth of a cent.
const think = rulesThink({ eve: eveDrafts(location.origin), drafts: () => door.now().items.filter((i) => i.state === "draft"), start: (rule, advice) => void door.start(rule, undefined, advice), eveSays: true });
const plug = thinkingPort(seam, think, { plug: "eve", generated: true, unread: EVE_UNREAD, failed: EVE_FAILED });

const places: MountPlace[] = [
  { id: "brief", name: "Needs you", find: "Needs you, the Brief", layout: "brief", rail: "home", scope: "The lab", back: "the Brief", brief: { checked: null, stale: null } },
  { id: "rules", name: "Rules", layout: "canvas", scope: "Rules, in the lab", back: "Rules", surface: "rules" },
];

const root = document.getElementById("root");
if (!root) throw new Error("The lab's page has no root element.");
createRoot(root).render(
  <StrictMode>
    <ShellPage>
      <AppMount
        app={{ id: "lines-lab", name: "Lines, the lab", scope: "Parts to look at", mark: { image: MARK } }}
        me={me}
        seam={seam}
        plug={plug}
        agent="eve"
        places={places}
        surfaces={{ rules: rulesetSurface(door) }}
        looks={looks}
        defaults={defaults}
        plant={plantFromUrl()}
      />
    </ShellPage>
  </StrictMode>,
);
