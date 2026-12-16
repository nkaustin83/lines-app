// A second person's whole path through a deployed Lines, as Vercel would run it: they make an account, wait for the owner's
// yes, become a member, chat once, draft one rule, and are refused a race. The app is the real production build, over a real
// Postgres on this machine. GitHub's sign-in and the AI Gateway are stand-ins in this proof's own process, test/stand-ins.mjs,
// and every other call beyond this machine is written down and stopped. No key is read, and none is needed.
//
//   pnpm --dir agents/brief prove:member
import { execSync, spawn } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { cpSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { agentDir, check, finish, freePort, reached, seedCatalog, tried, wait, watcher, work } from "./harness.mjs";
import { postgresHere } from "./postgres-here.mjs";

const root = join(agentDir, "..", "..");
const { github: owner } = JSON.parse(readFileSync(join(root, "config", "owner.json"), "utf8"));
if (!owner) {
  console.log("FAIL  This copy has no owner yet. Run pnpm lines init first, and say who owns it.");
  process.exit(1);
}
const PERSON = { login: "made-up-member", id: 4242 };
const DRAFT = { id: "has-steps", question: "Pick whether this GitHub issue says how to make the problem happen again.", options: [{ id: "has-steps", sentence: "It gives the steps to make it happen again." }, { id: "no-steps", sentence: "It gives no steps." }], wayOut: null };
const SAYS = [
  { when: "draft a rule", answer: { says: "Here is a draft.", changes: false, draft: DRAFT, advice: ["Ask whether a screen recording counts as steps."] } },
  { when: "How are my rules doing", answer: { says: "Type is filing on its own. Priority and area still ask.", changes: false, draft: null, advice: [] } },
];

const plain = Object.fromEntries(Object.entries(process.env).filter(([name]) => /^(path|systemroot|temp|tmp|tmpdir|home|userprofile|comspec|pathext|appdata|localappdata|programdata|lang)$/i.test(name)));
seedCatalog(agentDir);
execSync("pnpm exec eve build", { cwd: agentDir, env: { ...plain, LINES_ZONE: "" }, stdio: ["ignore", "ignore", "inherit"], timeout: 300_000 });
const built = join(work, "built-member");
cpSync(join(agentDir, ".output"), built, { recursive: true });

const postgres = await postgresHere();
for (const statement of readFileSync(join(agentDir, "tables.sql"), "utf8").replace(/^--.*$/gm, "").split(";")) if (statement.trim() !== "") await postgres.db.query(statement);
const rows = async (sql) => (await postgres.db.query(sql)).rows;

const port = await freePort();
const base = `http://127.0.0.1:${port}`;
const watch = join(work, "member-out.txt");
const answered = join(work, "member-stand-ins.txt");
const SECRET = "made-up-and-longer-than-32-characters";
const app = spawn(process.execPath, [join(built, "server", "index.mjs")], {
  cwd: built,
  stdio: "ignore",
  env: {
    ...plain, NODE_ENV: "production", VERCEL_ENV: "production", PORT: String(port), HOST: "127.0.0.1",
    NODE_OPTIONS: `--import ${pathToFileURL(join(agentDir, "test", "stand-ins.mjs")).href} ${watcher}`, WATCH_FILE: watch, STAND_IN_FILE: answered, STAND_IN: JSON.stringify({ person: PERSON, says: SAYS }),
    DATABASE_URL: postgres.url, BETTER_AUTH_URL: base, BETTER_AUTH_SECRET: SECRET, LINES_GITHUB_CLIENT_ID: "made-up-id", LINES_GITHUB_CLIENT_SECRET: "made-up",
    LINES_ADMINS: `${owner}:1`, LINES_RULES_REPO: "made-up/rules", LINES_RULES_BRANCH: "main", LINES_REPO: "made-up/sandbox", AI_GATEWAY_API_KEY: "made-up",
  },
});

/** What is in rules/, as one fingerprint. */
const rulesNow = () => {
  const hash = createHash("sha256");
  for (const file of readdirSync(join(root, "rules"), { recursive: true, encoding: "utf8" }).sort()) {
    try {
      hash.update(file).update(readFileSync(join(root, "rules", file)));
    } catch {
      hash.update(file);
    }
  }
  return hash.digest("hex");
};
const gateway = () => tried(answered).filter((line) => line.includes("ai-gateway.vercel.sh")).length;
const at = `${base}/eve/v1/lines`;
const cookiesOf = (response) => response.headers.getSetCookie().map((one) => one.split(";")[0]).filter((one) => !one.endsWith("="));
const ask = (cookie, text, more = {}) => fetch(`${at}/chat`, { method: "POST", headers: { origin: base, "content-type": "application/json", cookie }, body: JSON.stringify({ turns: [{ by: "person", text }], draft: null, ...more }) });

try {
  for (const end = Date.now() + 60_000; ; await wait(250)) {
    if ((await fetch(`${base}/eve/v1/health`).catch(() => null)) !== null) break;
    if (Date.now() > end || app.exitCode !== null) throw new Error("the built app did not start");
  }
  const rulesBefore = rulesNow();

  // 1. They press Create an account, and sign in with GitHub.
  const begin = await fetch(`${at}/sign-in?create`, { redirect: "manual", headers: { "sec-fetch-site": "same-origin", "sec-fetch-dest": "document" } });
  const to = URL.parse(begin.headers.get("location") ?? "");
  const back = await fetch(`${at}/auth/callback/github?code=made-up-code&state=${encodeURIComponent(to?.searchParams.get("state") ?? "")}`, { redirect: "manual", headers: { cookie: cookiesOf(begin).join("; ") } });
  const theirs = cookiesOf(back).join("; ");
  const [made] = await rows(`select "id", "login", "role" from "lines_user" where "login" = '${PERSON.login}'`);
  const who = await (await fetch(`${at}/who`, { headers: { cookie: theirs } })).json();
  check("A second person creates an account", made !== undefined && made.role === null && who.handle === PERSON.login && who.role === "waiting", `${begin.status}, ${back.status}, ${JSON.stringify(who)}`);

  // 2. Until the owner says yes, the chat and a draft are refused, and no model is called.
  const waiting = [(await fetch(`${at}/chat`, { headers: { cookie: theirs } })).status, (await ask(theirs, "How are my rules doing?")).status, (await ask(theirs, "Please draft a rule for issues that give steps.")).status];
  check("They wait: until the owner says yes, they cannot chat or draft, and no model is called", waiting.join() === "403,403,403" && gateway() === 0 && (await rows("select seq from lines_chats")).length === 0, waiting.join(" "));

  // 3. The owner, signed in, says yes to them as a member.
  // As a GitHub sign-in keeps the owner: GitHub's own address for their number, which reaches no one, and no real one.
  await postgres.db.query(`insert into "lines_user" ("id", "name", "email", "emailVerified", "login", "githubId") values ('owner-row', 'owner', '1@users.noreply.github.com', true, $1, '1')`, [owner]);
  await postgres.db.query(`insert into "lines_session" ("id", "expiresAt", "token", "updatedAt", "userId") values ('owner-session', now() + interval '1 hour', 'owner-token', now(), 'owner-row')`);
  const ownerCookie = `lines.session_token=${encodeURIComponent(`owner-token.${createHmac("sha256", SECRET).update("owner-token").digest("base64")}`)}`;
  const yes = await fetch(`${at}/people`, { method: "POST", headers: { origin: base, "content-type": "application/json", cookie: ownerCookie }, body: JSON.stringify({ do: "member", id: made?.id }) });
  const now = await (await fetch(`${at}/who`, { headers: { cookie: theirs } })).json();
  check("The owner's yes makes them a member", yes.status === 200 && now.role === "member", `HTTP ${yes.status}, ${now.role}`);

  // 4. They chat once.
  const talked = await ask(theirs, "How are my rules doing?");
  const said = await talked.json();
  check("They chat once, with the stand-in model", talked.status === 200 && said.says === SAYS[1].answer.says && said.draft === null && said.costUsd === 0.0003 && gateway() === 1, `HTTP ${talked.status}`);

  // 5. They draft one rule. Nothing is written: not to rules/, and not to any repo.
  const drafted = await ask(theirs, "Please draft a rule for issues that give steps.");
  const draft = await drafted.json();
  const writes = tried(answered).filter((line) => !line.startsWith("GET ") && !line.includes("ai-gateway.vercel.sh") && !line.endsWith("/login/oauth/access_token"));
  check("They draft one rule, and nothing is written to rules/", drafted.status === 200 && draft.draft?.id === "has-steps" && draft.draft.acceptedBy === null && rulesNow() === rulesBefore && writes.length === 0 && gateway() === 2, `HTTP ${drafted.status}, ${writes.join(", ")}`);

  // 6. They cannot race.
  const race = (body) => fetch(`${at}/race`, { method: "POST", headers: { origin: base, "content-type": "application/json", cookie: theirs }, body: JSON.stringify({ rule: "type", models: ["made-up/model-1"], from: "issues", ...body }) });
  const raced = [(await race({ do: "plan" })).status, (await race({ do: "run", capUsd: 0.01, estimateUsd: 0.01 })).status];
  check("They cannot race: they are refused, no race is kept, and no model is called", raced.join() === "403,403" && (await rows("select id from lines_races")).length === 0 && gateway() === 2, raced.join(" "));

  // 7. Only the stand-ins answered, and nothing else was reached.
  check("Nothing left this machine", reached(watch).length === 0, reached(watch).join(", "));
} finally {
  app.kill();
  await postgres.close();
}
finish();
