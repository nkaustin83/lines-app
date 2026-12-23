// The export: a SKILL.md and a ready-made eve mount beside the rule.json of each rule this copy's owner accepted. They name the rule and
// nothing it says, so a word changed in rule.json, or a line signed, never leaves them stale. Sorts alone: the mount on npm,
// @eve-lines/eve 0.1.1, knows no other type, and refuses a rule.json that names one.
//
//   node agents/brief/scripts/export-rules.mjs [another copy of Lines]
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { readRuleset } from "@eve-lines/rules";
import { diskRepo } from "@eve-lines/rules/disk";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
export const RULES = join(ROOT, "rules");

export const skill = (id) => `---
name: lines-${id}
description: Mount the Lines decision rule "${id}" in an eve agent. A person gets the rule's question, and your own code acts on the answer. Use it when adding this rule to an agent.
---

# Mount the rule: ${id}

This folder is one **decision rule**: one question, with fixed options. Read \`rule.json\` first. It holds the question, the options, and a sentence for each.

Mounted in an eve agent, the rule becomes one tool, \`${id.replace(/-/g, "_")}__decide\`. The agent hands it something to decide about. A person gets the question, wherever the agent talks to people. Then your own function gets the answer.

## Before you start

- You need an eve agent: a folder named \`agent\`, and \`eve\` in its \`package.json\`. Node 24 or later.
- \`@eve-lines/eve\` is on npm, 0.1.0 or later. If step 1 fails, stop and say so.
- If \`acceptedBy\` in \`rule.json\` does not name the person you are working for, show them the question and every option first, and go on only once they say yes.

## Steps

1. Run \`pnpm add @eve-lines/eve\`, or the same with the project's own package manager.
2. Copy \`rule.json\` to \`agent/lib/rules/${id}/rule.json\`. Change none of its words.
3. Copy \`eve/${id.replace(/-/g, "_")}.ts\` to \`agent/extensions/${id.replace(/-/g, "_")}.ts\`.
4. In that file, fill in \`act\`. It runs once a person has answered. \`about\` is what the agent asked about, and \`pick\` is the option's id. Ask the person what a pick should do, unless it is plain. It may run twice if it fails part way, so make it safe to repeat.
5. In the agent's instructions, add one line that says when to call the tool. Pass the title and body exactly as they came.
6. Run \`pnpm exec eve build\`. Then start \`eve dev\`, have the agent decide one thing, answer the question, and check that \`act\` ran.

## What must stay true

- **The agent's own model never picks.** Do not list the options in its instructions, ask it what it would choose, or let it call \`act\`. The tool tells it only whether something was done.
- **No model writes the words.** The question and the sentences come from \`rule.json\`, as a person wrote them.
- **Nothing acts without a person's yes.**

## If there is a lines.json here

Its owner signed it. It names one decision model, and the score above which the rule leads with that model's pick. A person still says yes.

- It was measured on its owner's cases. **Do not use it on other work:** leave it out, and the rule asks with every option. A rule whose \`floor\` is \`skip\` then asks nothing at all.
- To use it, copy it beside \`rule.json\`, and take the comment marks off two lines in the mount. The agent needs access to Vercel's AI Gateway.
- If it says \`"zeroDataRetention": false\`, that model keeps what it is sent. Say so to the person, in those words, and get a yes first.
- Never write one or change one. Only its owner signs.
`;

export const mount = (id) => `// The rule "${id}", mounted in an eve agent. Copy this to agent/extensions/${id.replace(/-/g, "_")}.ts. SKILL.md, in the rule's folder, says the rest.
import lines from "@eve-lines/eve";

import rule from "../lib/rules/${id}/rule.json" with { type: "json" };
// import signed from "../lib/rules/${id}/lines.json" with { type: "json" };

export default lines({
  rule,
  // lines: signed,
  async act({ about, pick }) {
    // Your code goes here: what a yes to \`pick\` does to \`about\`.
    throw new Error(\`Nothing is set up yet to do "\${pick}" for \${about}.\`);
  },
});
`;

/**
 * Why a rule cannot be mounted yet, in plain words, or null when it can. A Sort's file never says its type: whatever writes a
 * rule leaves it out. This never takes it out itself, since that file is the one its owner accepted.
 */
export function notMounted({ id, form }) {
  if (form === undefined) return null;
  if (form === "sort") return `${id} is a Sort, and its rule.json says so in "form". The mount on npm refuses a file with that field. Save the rule again in the workbench, which leaves it out, then export it.`;
  return `${id} is a ${form === "flag" ? "Flag" : "Rate"}. Only a Sort can be mounted in another agent today: the mount on npm, @eve-lines/eve 0.1.1, does not know the other types. Your coding agent can still ask it over MCP.`;
}

const idsIn = (rules) => readdirSync(rules, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(join(rules, d.name, "rule.json"))).map((d) => d.name).sort();
const fileOf = (rules, id) => JSON.parse(readFileSync(join(rules, id, "rule.json"), "utf8"));

/**
 * Each Sort whose file names someone who accepted it, whoever that is. The package itself goes by no more than that, so its proof,
 * prove-mount.mjs, mounts these in any copy, whoever owns it. What a person is given goes by the owner's own yes: exportOf.
 */
export const asTheyCame = (rules = RULES) => idsIn(rules).filter((id) => fileOf(rules, id).acceptedBy !== null && notMounted({ id, form: fileOf(rules, id).form }) === null);

/**
 * What the export writes in a copy of Lines, by rule, and why it leaves out each of the others. Whose yes counts is
 * packages/rules' to say, as it is for the Brief's list: the owner's alone. So after `lines init` a rule that came with Lines
 * is a draft to its new owner until they accept it, and its file keeps who accepted it first. In a copy no one owns yet, each is
 * taken as it came. It throws where it cannot read who owns the copy, or their yeses.
 */
export async function exportOf(root = ROOT) {
  const set = await readRuleset((await diskRepo(root).read()).files);
  const unread = set.problems.find((p) => p.unread && ["config/owner.json", "rules/yeses.json"].includes(p.file));
  if (unread) throw new Error(`${unread.file} cannot be read, so whose yes counts here is not known.`);
  const rules = join(root, "rules");
  /** Why this rule is left out, or null. A Flag or a Rate says that first, since accepting it would not help. */
  const why = (id) => {
    const state = set.rules.find((r) => r.id === id);
    if (state === undefined) return `${id}: ${set.problems.find((p) => p.file === `rules/${id}/rule.json`)?.problem ?? "it cannot be read."}`;
    const never = notMounted({ id, form: fileOf(rules, id).form });
    if (never !== null) return never;
    if (set.owner === null ? state.rule.acceptedBy !== null : state.state !== "draft") return null;
    if (state.changedSinceAccepted) return `${id} is a draft: its words changed since you accepted it. Accept it again, then run this again.`;
    if (set.owner !== null && state.acceptedBySomeoneElse !== null) return `${id} is a draft to you: ${state.acceptedBySomeoneElse} accepted it, and you have not. Accept it first, then run this again.`;
    return `${id} is a draft. Accept it first, then run this again.`;
  };
  const all = idsIn(rules).map((id) => ({ id, why: why(id) }));
  return {
    exported: all.filter((r) => r.why === null).map(({ id }) => ({ id, files: { "SKILL.md": skill(id), [`eve/${id.replace(/-/g, "_")}.ts`]: mount(id) } })),
    left: all.filter((r) => r.why !== null).map((r) => r.why),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = resolve(process.argv[2] ?? ROOT);
  try {
    const { exported, left } = await exportOf(root);
    for (const why of left) console.log(`Not exported: ${why}`);
    for (const { id, files } of exported) {
      for (const [file, text] of Object.entries(files)) {
        mkdirSync(dirname(join(root, "rules", id, file)), { recursive: true });
        writeFileSync(join(root, "rules", id, file), text);
      }
      console.log(`rules/${id}: ${Object.keys(files).join(", ")}`);
    }
  } catch (error) {
    console.error(`Nothing was exported. ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
