// The rules as the page was built with them may be old, so on the signed-in page nothing may hold them but what gives a member theirs. A file
// that reads them is named here, with why, and a new one fails until it is.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const SRC = new URL("../", import.meta.url);
const HOLDS: Record<string, string> = {
  "main.tsx": "the page anyone may read, which reads no server and says its rules are as the page was built",
  "admin.tsx": "for a member, whose own GitHub may not open the repo the rules are in, and who is told they are as the page was built",
  "mount.tsx": "when the page was built, and whose issues the rules are for",
  "lab/lab.tsx": "the lab, on made-up rules beside the build's",
};
const text = (path: string) => readFileSync(new URL(path, SRC), "utf8");

test("only these files hold the rules the page was built with, and the signed-in page hands them to a member's place alone", () => {
  const files = (readdirSync(SRC, { recursive: true }) as string[]).map((f) => f.replaceAll("\\", "/")).filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".test.ts"));
  assert.ok(files.includes("rules/rule-files.ts"), "the files were found");
  assert.deepEqual(files.filter((f) => /from "[^"]*\/rule-files\.ts"/.test(text(f))).sort(), Object.keys(HOLDS).sort());
  const uses = text("admin.tsx").split("\n").filter((l) => l.includes("rulesetFiles") && !l.startsWith("import"));
  assert.equal(uses.length, 1);
  assert.match(uses[0]!, /role === "member" \? \{ built: \{ files: rulesetFiles, at: builtAt \} \} : \{\}/);
  // The mount takes the time and the project's name, and none of the rules.
  assert.match(text("mount.tsx"), /import \{ builtAt, project \} from "\.\/rules\/rule-files\.ts"/);
});
