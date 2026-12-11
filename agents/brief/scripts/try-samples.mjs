// Records the try route's own answers to four made-up issues, so a page can show them and call nothing:
// agents/brief/try-samples.json. It asks the real models your signed lines name, so it costs a little.
//
//   node agents/brief/scripts/try-samples.mjs        says what it would cost, and calls nothing
//   node agents/brief/scripts/try-samples.mjs --go   asks, and writes the file
//
// It spends AI_GATEWAY_API_KEY, or LINES_TRY_KEY, as the shell has it. Neither is ever printed or kept.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import "../test/agent-imports.ts";

const FILE = new URL("../try-samples.json", import.meta.url);

/** Made up, every word, and about no one. */
export const ISSUES = [
  { id: "crash", title: "The dev server crashes on start after the last update", body: "Since the update, the dev server stops right away with an error: cannot read a property of undefined. Going back one version fixes it. It happens in every project I tried." },
  { id: "theme", title: "Add a dark theme to the terminal view", body: "The terminal view is bright white, which is hard on the eyes at night. A dark theme, or one that follows my computer's own setting, would help." },
  { id: "buttons", title: "The approval buttons in Slack stop working after the first one", body: "The agent asks for my approval in a channel. The first time, the button works. After that, pressing it does nothing and the agent waits for ever. I have to start over." },
  { id: "guide", title: "One step in the schedules guide does not match its example", body: "Step 3 says to set a time zone. The example under it has none. I could not tell which one is right." },
];

/** Well over what a call has cost in any race so far, in cents. */
const CENTS_A_CALL = 0.1;
const MOST_CENTS = 5;

/** Asks `answer`, the try route's own code, each issue. Throws unless every one is answered in full. */
export async function record(answer, issues = ISSUES) {
  const samples = [];
  for (const { id, title, body } of issues) {
    const response = await answer(new Request("https://lines.example/eve/v1/try", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title, body }) }));
    if (response.status !== 200) throw new Error(`${id}: the try route answered ${response.status}. Nothing was written.`);
    const said = await response.json();
    if (!Array.isArray(said.rules) || said.rules.length === 0 || said.rules.some((r) => r.pick === null || r.score === null)) throw new Error(`${id}: not every rule answered. Nothing was written.`);
    samples.push({ id, title, body, answer: said });
  }
  return samples;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const key = process.env.LINES_TRY_KEY || process.env.AI_GATEWAY_API_KEY;
  // The owner's own rules and lines, as production has them, and this machine's files in place of its database.
  for (const name of ["LINES_SPIKE", "LINES_DECISION_MODEL", "VERCEL_ENV", "DATABASE_URL", "LINES_TRY_SITES"]) delete process.env[name];
  Object.assign(process.env, { LINES_TRY: "1", LINES_TRY_SALT: "made-up", LINES_TRY_KEY: key ?? "", LINES_STORE_DIR: mkdtempSync(join(tmpdir(), "lines-samples-")) });
  const { signedRules } = await import("../agent/lib/lane.ts");
  const { answerTry } = await import("../agent/lib/try.ts");
  const { theStore } = await import("../agent/lib/store.ts");
  const rules = signedRules().length;
  const calls = ISSUES.length * rules;
  const cents = calls * CENTS_A_CALL;
  console.log(`${ISSUES.length} made-up issues, ${rules} signed rules: ${calls} calls, at most about ${cents.toFixed(1)} cents.`);
  const stop = (why) => {
    console.error(why);
    process.exit(1);
  };
  if (rules === 0) stop("No rule here is signed, so there is nothing to record.");
  if (cents > MOST_CENTS) stop(`That may pass ${MOST_CENTS} cents, so it waits for a yes.`);
  if (!process.argv.includes("--go")) stop("Nothing was called. Add --go to ask.");
  if (!key) stop("There is no Gateway key in this shell, so nothing was called.");
  try {
    const samples = await record(answerTry);
    writeFileSync(FILE, `${JSON.stringify({ about: "Recorded once from the try route's own code, on made-up issues. A page shows these and calls nothing. scripts/try-samples.mjs writes it.", recordedAt: new Date().toISOString(), samples }, null, 2)}\n`);
    const log = await (await theStore()).calls();
    const spent = log.reduce((sum, call) => sum + (call.costUsd ?? 0), 0) * 100;
    // Counts alone: it goes in the ledger of races.
    console.log(`Asked ${log.length}, answered ${log.filter((c) => c.outcome === "answered").length}, failed ${log.filter((c) => c.outcome !== "answered").length}. Spent ${spent.toFixed(4)} cents${log.some((c) => c.costUsd === null) ? ", and not every call said its cost" : ""}. Models: ${[...new Set(log.map((c) => c.answeredModel ?? c.requestedModel))].join(", ")}.`);
  } catch (error) {
    stop(error instanceof Error ? error.message : "It failed, and nothing was written.");
  }
}
