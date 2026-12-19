// The Brief's build makes its own list of rules right, first, from rules/ and config/owner.json: the orchestrator's order of Dec 19.
// The app runs whatever agent/lib/brief-rules.generated.ts says, and until now no build held it to rules/: an update with one
// step forgotten would have run a rule its owner never accepted, or one they had turned off.
//
// The engine's function writes it, the one every yes uses, only where it is stale, in the copy that is being built. This calls it
// and says what it did. Where rules/ cannot be read the build stops, so the version that is live stays as it is: it never builds
// with an old list, or an empty one by mistake. eve dev, the tests and the proofs do not run it.
//
//   node agents/brief/scripts/rules-list.mjs        vercel.json's buildCommand and package.json's build run it first
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { listForBuild } from "@eve-lines/rules/disk";

/** The one line the build's log gets. Rules by name and number alone, never a word of one. */
export function saidOf({ wrote, runs, asked, was }) {
  const n = runs.length + asked.length;
  const now = `${n} ${n === 1 ? "rule" : "rules"}, ${runs.length} in the Brief and ${asked.length} only when asked`;
  if (!wrote) return `The Brief's list of rules is current: ${now}.`;
  if (was === null) return `The Brief's list of rules could not be read, so this build wrote it again from rules/: ${now}.`;
  const changed = [["It adds to the Brief", runs.filter((id) => !was.runs.includes(id))], ["It takes from the Brief", was.runs.filter((id) => !runs.includes(id))]].filter(([, ids]) => ids.length > 0);
  return `The Brief's list of rules was stale, so this build wrote it again from rules/: ${now}.${changed.map(([what, ids]) => ` ${what}: ${ids.join(", ")}.`).join("")}`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    console.log(saidOf(await listForBuild(resolve(fileURLToPath(new URL("../../..", import.meta.url))))));
  } catch (error) {
    console.error(`This build stopped, so the version that is live stays as it is. ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
