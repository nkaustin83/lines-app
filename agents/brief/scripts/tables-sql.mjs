// Copies tables.sql into a file the Brief's build can hold, so a deploy makes its own tables on its first boot: eve's build
// carries code, not a loose .sql file. Run it when tables.sql changes. A test fails when the copy is stale.
//
//   node agents/brief/scripts/tables-sql.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const FROM = new URL("../tables.sql", import.meta.url);
export const INTO = new URL("../agent/lib/tables-sql.generated.ts", import.meta.url);

export function copyOf(words) {
  return `// Written by scripts/tables-sql.mjs, from tables.sql. Do not edit it. A test fails when it is stale.\nexport const TABLES_SQL = ${JSON.stringify(words.replace(/\r\n/g, "\n"))};\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(INTO, copyOf(readFileSync(FROM, "utf8")));
  console.log("Copied tables.sql.");
}
