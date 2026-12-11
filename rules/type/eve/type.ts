// The rule "type", mounted in an eve agent. Copy this to agent/extensions/type.ts. SKILL.md, in the rule's folder, says the rest.
import lines from "@eve-lines/eve";

import rule from "../lib/rules/type/rule.json" with { type: "json" };
// import signed from "../lib/rules/type/lines.json" with { type: "json" };

export default lines({
  rule,
  // lines: signed,
  async act({ about, pick }) {
    // Your code goes here: what a yes to `pick` does to `about`.
    throw new Error(`Nothing is set up yet to do "${pick}" for ${about}.`);
  },
});
