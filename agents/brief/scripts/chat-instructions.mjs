// Copies the drafting agent's instructions, apps/workbench/agent/instructions.md, into a file the Brief's build can hold:
// eve refuses to read a file of another package's as text. Run it when those change. A test fails when the copy is stale.
//
//   node agents/brief/scripts/chat-instructions.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const FROM = new URL("../../../apps/workbench/agent/instructions.md", import.meta.url);
export const INTO = new URL("../agent/lib/chat-instructions.generated.ts", import.meta.url);

export function copyOf(words) {
  return `// Written by scripts/chat-instructions.mjs, from apps/workbench/agent/instructions.md. Do not edit it. A test fails when it is stale.\nexport const CHAT_INSTRUCTIONS = ${JSON.stringify(words.replace(/\r\n/g, "\n"))};\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(INTO, copyOf(readFileSync(FROM, "utf8")));
  console.log("Copied the drafting agent's instructions.");
}
