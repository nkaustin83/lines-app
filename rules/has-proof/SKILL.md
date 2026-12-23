---
name: lines-has-proof
description: Mount the Lines decision rule "has-proof" in an eve agent. A person gets the rule's question, and your own code acts on the answer. Use it when adding this rule to an agent.
---

# Mount the rule: has-proof

This folder is one **decision rule**: one question, with fixed options. Read `rule.json` first. It holds the question, the options, and a sentence for each.

Mounted in an eve agent, the rule becomes one tool, `has_proof__decide`. The agent hands it something to decide about. A person gets the question, wherever the agent talks to people. Then your own function gets the answer.

## Before you start

- You need an eve agent: a folder named `agent`, and `eve` in its `package.json`. Node 24 or later.
- `@eve-lines/eve` is on npm, 0.1.0 or later. If step 1 fails, stop and say so.
- If `acceptedBy` in `rule.json` does not name the person you are working for, show them the question and every option first, and go on only once they say yes.

## Steps

1. Run `pnpm add @eve-lines/eve`, or the same with the project's own package manager.
2. Copy `rule.json` to `agent/lib/rules/has-proof/rule.json`. Change none of its words.
3. Copy `eve/has_proof.ts` to `agent/extensions/has_proof.ts`.
4. In that file, fill in `act`. It runs once a person has answered. `about` is what the agent asked about, and `pick` is the option's id. Ask the person what a pick should do, unless it is plain. It may run twice if it fails part way, so make it safe to repeat.
5. In the agent's instructions, add one line that says when to call the tool. Pass the title and body exactly as they came.
6. Run `pnpm exec eve build`. Then start `eve dev`, have the agent decide one thing, answer the question, and check that `act` ran.

## What must stay true

- **The agent's own model never picks.** Do not list the options in its instructions, ask it what it would choose, or let it call `act`. The tool tells it only whether something was done.
- **No model writes the words.** The question and the sentences come from `rule.json`, as a person wrote them.
- **Nothing acts without a person's yes.**

## If there is a lines.json here

Its owner signed it. It names one decision model, and the score above which the rule leads with that model's pick. A person still says yes.

- It was measured on its owner's cases. **Do not use it on other work:** leave it out, and the rule asks with every option. A rule whose `floor` is `skip` then asks nothing at all.
- To use it, copy it beside `rule.json`, and take the comment marks off two lines in the mount. The agent needs access to Vercel's AI Gateway.
- If it says `"zeroDataRetention": false`, that model keeps what it is sent. Say so to the person, in those words, and get a yes first.
- Never write one or change one. Only its owner signs.
