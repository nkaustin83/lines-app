// A visitor's try, shown on the real eve dev: what it answers, what it refuses, and what it keeps. The model is a
// mock, and nothing leaves this machine.
//
//   node agents/brief/scripts/prove-try.mjs
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { agentDir, check, finish, OUTSIDE, standInGitHub, standInSlack, wait, withEve } from "./harness.mjs";

const TRY = "/eve/v1/try";
const ISSUE = { title: "Dev server crash on start", body: "It exits before it is ready." };
const post = (base, body, headers = {}) => fetch(`${base}${TRY}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const from = (address) => ({ "x-vercel-forwarded-for": address });
const filesIn = (dir) => (existsSync(dir) ? readdirSync(dir, { recursive: true }).map((f) => join(dir, f)).filter((f) => statSync(f).isFile()) : []);
const callsIn = (dir) => (existsSync(join(dir, "calls.jsonl")) ? readFileSync(join(dir, "calls.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []);

try {
  console.log("A visitor's try, turned on:");
  const slack = await standInSlack();
  const github = await standInGitHub([]);
  await withEve("try", { LINES_TRY: "1", LINES_TRY_SALT: "made-up-salt", SLACK_API_BASE_URL: slack.url, GITHUB_API_BASE_URL: github.url }, async ({ base, storeDir, log, out }) => {
    const started = Date.now();
    const response = await post(base, ISSUE, from("203.0.113.1"));
    const { rules } = await response.json();
    check("It answers with the pick, the score, and what the dial does, of each signed rule the Brief runs", response.status === 200 && rules.map((r) => `${r.rule}:${r.does}`).join() === "type:file,priority:ask,area:ask,needs-docs:nothing,effort:ask", rules.map((r) => `${r.rule} ${r.pick} ${r.score} ${r.does}`).join("; "));

    const word = `zyxword${Date.now()}`;
    await post(base, { title: `A ${word} crash`, body: word }, from("203.0.113.1"));
    await post(base, { title: word.repeat(40), body: word }, from("203.0.113.1"));
    check("A page on another site is refused", (await post(base, ISSUE, { ...from("203.0.113.2"), origin: "https://evil.example" })).status === 403);
    check("A plain form is refused", (await fetch(`${base}${TRY}`, { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify(ISSUE) })).status === 415);

    const statuses = await Promise.all(Array.from({ length: 30 }, () => post(base, ISSUE, from("203.0.113.9")).then((r) => r.status)));
    const before = callsIn(storeDir).length;
    const past = await post(base, ISSUE, from("203.0.113.9"));
    check("Thirty at once: twenty are answered, ten get 429", statuses.filter((s) => s === 200).length === 20 && statuses.filter((s) => s === 429).length === 10);
    check("Past twenty, no model is called", past.status === 429 && callsIn(storeDir).length === before);
    check("Every call is marked as a visitor's", callsIn(storeDir).length > 0 && callsIn(storeDir).every((c) => c.visitor === true), `${callsIn(storeDir).length} calls`);

    await wait(6000);
    const traces = filesIn(join(agentDir, ".eve", "traces")).filter((f) => statSync(f).mtimeMs >= started);
    const kept = [...filesIn(storeDir), ...traces].filter((f) => readFileSync(f).includes(word));
    check("Nothing typed is in the store, the traces, or the log", kept.length === 0 && !log().includes(word), kept.join(", "));
    check("No ticket is kept, so there is nothing to apply", !existsSync(join(storeDir, "tickets.json")) && !existsSync(join(storeDir, "effects.jsonl")));
    check("No address is kept", filesIn(storeDir).every((f) => !readFileSync(f, "utf8").includes("203.0.113")));
    check("Nothing was sent to Slack or GitHub", slack.calls.length === 0 && github.calls.length === 0 && out().every((h) => !OUTSIDE.test(h)));
  });
  slack.close();
  github.close();

  console.log("\nTurned off, as it is by default:");
  await withEve("try-off", {}, async ({ base, storeDir }) => {
    check("It is not there", (await post(base, ISSUE)).status === 404 && callsIn(storeDir).length === 0);
  });
} catch (error) {
  console.error(error);
  check("The proof finished", false);
} finally {
  finish();
}
