// Where a person reads the call log: what was asked each day, what it cost, and what failed. Counts only. The log
// holds no words from an issue.
//
//   node agents/brief/scripts/log.mjs [the store's folder, .lines by default]
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { DAY_CAP, dayOf, isTry } from "../agent/lib/cap.ts";

const dir = resolve(process.argv[2] ?? process.env.LINES_STORE_DIR ?? ".lines");
const path = join(dir, "calls.jsonl");
if (!existsSync(path)) {
  console.log(`No call log in ${dir}.`);
} else {
  const days = new Map();
  for (const line of readFileSync(path, "utf8").split("\n").filter(Boolean)) {
    const call = JSON.parse(line);
    const day = days.get(dayOf(call.at)) ?? { asks: 0, usd: 0, unpriced: 0, failed: 0, rules: new Map(), tries: 0, triesUsd: 0 };
    days.set(dayOf(call.at), day);
    if (isTry(call)) {
      day.tries += 1;
      day.triesUsd += call.costUsd ?? 0;
      continue;
    }
    day.asks += 1;
    day.usd += call.costUsd ?? 0;
    if (call.outcome === "error") day.failed += 1;
    else if (call.costUsd === null) day.unpriced += 1;
    day.rules.set(call.rule, (day.rules.get(call.rule) ?? 0) + 1);
  }
  for (const [day, d] of [...days].sort()) {
    const rules = [...d.rules].map(([rule, n]) => `${rule} ${n}`).join(", ");
    console.log(`${day}  ${d.asks} asks, ${(d.usd * 100).toFixed(3)} of ${DAY_CAP.usd * 100} cents${d.unpriced ? `, ${d.unpriced} with no price given` : ""}${d.failed ? `, ${d.failed} failed` : ""}. ${rules}${d.tries ? `. Visitors: ${d.tries} asks, ${(d.triesUsd * 100).toFixed(3)} cents` : ""}`);
  }
}
