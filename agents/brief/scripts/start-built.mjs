// Starts the app `eve build` last made, on this machine, as production would start it, with made-up values and a Postgres of its
// own that is gone when it stops. For trying the built routes by hand, a made-up admin signed in.
// No env file is read, and no key of yours is in it: no model is asked, and Slack and GitHub get made-up tokens they refuse.
// Unlike prove-deploy.mjs it stops no call beyond this machine, since an agent's sign-in reads that agent's own page.
//
// It starts the Brief's own server alone, and serves none of the workbench's pages: /admin.html, and so the sign-in page and the
// Allow page an agent's sign-in sends a person to, answer 404 here. On Vercel the pages are served in front of the app, as the
// workbench's prove-owner.mjs serves them. To try an agent's sign-in by hand, put the workbench's built pages in front of it:
// pnpm --dir apps/workbench run build.
//
//   pnpm --dir agents/brief exec eve build
//   node agents/brief/scripts/start-built.mjs [port]
import { spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { postgresHere } from "./postgres-here.mjs";

const agentDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const output = join(agentDir, ".output");
if (!existsSync(join(output, "server", "index.mjs"))) throw new Error("Nothing is built yet. First: pnpm --dir agents/brief exec eve build");
const port = Number(process.argv[2] ?? 4390);
const base = `http://127.0.0.1:${port}`;
const SECRET = "made-up-and-longer-than-32-characters";

// Run from a folder of its own, so it finds no file of this checkout's.
const work = mkdtempSync(join(tmpdir(), "lines-built-"));
cpSync(output, work, { recursive: true });
const postgres = await postgresHere();
for (const statement of readFileSync(join(agentDir, "tables.sql"), "utf8").replace(/^--.*$/gm, "").split(";")) if (statement.trim() !== "") await postgres.db.query(statement);
await postgres.db.query(`insert into lines_user ("id", "name", "email", "emailVerified", "login", "githubId") values ('a', 'Made Up', '1234@users.noreply.github.com', true, 'made-up-admin', '1234')`);
await postgres.db.query(`insert into lines_session ("id", "expiresAt", "token", "updatedAt", "userId") values ('s', now() + interval '12 hours', 'made-up-token', now(), 'a')`);

const plain = Object.fromEntries(Object.entries(process.env).filter(([name]) => /^(path|systemroot|temp|tmp|tmpdir|home|userprofile|comspec|pathext|appdata|localappdata|programdata|lang)$/i.test(name)));
const app = spawn(process.execPath, [join(work, "server", "index.mjs")], {
  cwd: work,
  stdio: "inherit",
  env: { ...plain, NODE_ENV: "production", VERCEL_ENV: "production", PORT: String(port), HOST: "127.0.0.1", LINES_DECISION_MODEL: "off", DATABASE_URL: postgres.url, BETTER_AUTH_URL: base, BETTER_AUTH_SECRET: SECRET, LINES_GITHUB_CLIENT_ID: "made-up-id", LINES_GITHUB_CLIENT_SECRET: "made-up", LINES_ADMINS: "made-up-admin:1234", LINES_RULES_REPO: "made-up/sandbox", LINES_RULES_BRANCH: "main", LINES_REPO: "made-up/sandbox", LINES_BRIEF_CHANNEL: "C0MADEUP01", LINES_OWNER: "slack:T0MADEUP:U0OWNER", SLACK_BOT_TOKEN: "made-up-bot-token", SLACK_SIGNING_SECRET: "made-up-signing-secret", GITHUB_SANDBOX_TOKEN: "made-up-github-token" },
});
const stop = async () => {
  app.kill();
  await postgres.close().catch(() => {});
  rmSync(work, { recursive: true, force: true });
  process.exit();
};
app.on("exit", () => void stop());
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => void stop());
for (const end = Date.now() + 60_000; (await fetch(`${base}/eve/v1/health`).catch(() => null))?.status !== 200; await new Promise((r) => setTimeout(r, 250))) if (Date.now() > end) throw new Error("the built app did not start");

const cookie = `${encodeURIComponent(`made-up-token.${createHmac("sha256", SECRET).update("made-up-token").digest("base64")}`)}`;
console.log(`Lines is up at ${base}, with made-up values.
The rules' address: ${base}/eve/v1/mcp
A made-up admin is signed in by this cookie, good here alone: lines.session_token=${cookie}
It serves no pages: the sign-in and Allow pages are the workbench's, and answer 404 here.
Stop it with Ctrl+C.`);
