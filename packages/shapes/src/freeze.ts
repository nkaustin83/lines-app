// Writes the frozen JSON Schema files from the schemas. Run it only to change a frozen shape on purpose, in the same
// commit as the change, with one line in the commit that says what changed and which lane follows.
import { writeFileSync } from "node:fs";

import { briefOfJsonSchema, caseLabelsJsonSchema, ownerJsonSchema } from "./config.ts";
import { labelsJsonSchema, listsJsonSchema } from "./labels.ts";
import { linesJsonSchema } from "./lines.ts";
import { orderJsonSchema } from "./order.ts";
import { ruleJsonSchema } from "./rule.ts";
import { ticketJsonSchema } from "./ticket.ts";
import { yesesJsonSchema } from "./yeses.ts";

for (const [name, schema] of [
  ["rule", ruleJsonSchema()],
  ["ticket", ticketJsonSchema()],
  ["lines", linesJsonSchema()],
  ["labels", labelsJsonSchema()],
  ["lists", listsJsonSchema()],
  ["order", orderJsonSchema()],
  ["yeses", yesesJsonSchema()],
  ["owner", ownerJsonSchema()],
  ["brief", briefOfJsonSchema()],
  ["cases", caseLabelsJsonSchema()],
] as const) {
  writeFileSync(new URL(`../frozen/${name}.schema.json`, import.meta.url), `${JSON.stringify(schema, null, 2)}\n`);
}
console.log("Wrote the frozen schemas: rule, ticket, lines, labels, lists, order, yeses, owner, brief, and cases. Say in the commit what changed and which lane follows.");
