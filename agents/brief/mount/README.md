# @eve-lines/eve

Mount a [Lines](https://github.com/nkaustin83/lines-app) decision rule in an [eve](https://eve.dev) agent.

A rule is one question with fixed options, in a file called `rule.json`. Mounted, it becomes one tool your agent can call. A person gets the question, wherever your agent talks to people. Your own function gets the answer.

```ts
// agent/extensions/type.ts
import lines from "@eve-lines/eve";

import rule from "../lib/rules/type/rule.json" with { type: "json" };

export default lines({
  rule,
  async act({ about, pick }) {
    await addLabel(about, pick);
  },
});
```

Your agent gets a tool named `type__decide`. Its model passes along what the thing says, and hears only whether it was done. It never sees the options, so it cannot pick one.

| Setting | What it is |
|---|---|
| `rule` | The rule's `rule.json` |
| `act` | What to do with the pick, once a person says yes. It may run twice if it fails part way, so make it safe to repeat |
| `lines` | The rule's `lines.json`, once its owner signs it. The rule then leads with the decision model's pick when the score is high enough. Without it, it asks, with every option |

Nothing happens without a person's yes. Filing on its own comes later.

## Licence

The code is MIT. The licence does not cover the Lines name or logo, which stay Built By APE's.
