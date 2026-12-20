// Loaded before the app, in prove-owner.mjs's built app alone, by `--import`. It answers, in place of fetch, every address beyond
// this machine that an owner's walk reaches: Resend, which hands the proof each code; GitHub, which makes the App, installs it, and
// keeps the rules repo's commits (packages/rules' own stand-in) and a repo of closed issues to race on; Slack; and the AI Gateway,
// with a made-up model: it has a price, as a race needs, and nothing is spent, since nothing reaches the Gateway. No key is real, and nothing here is reached by a deployed app: no file of it is loaded
// there. Each answer is written down in OWNER_STAND_IN's folder, for the proof to read.
import { generateKeyPairSync } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const { standInGitHub } = await import(new URL("../../../packages/rules/test/stand-in-github.ts", import.meta.url).href);
const { withPulls } = await import(new URL("./stand-in-pulls.ts", import.meta.url).href);

/** { dir, person: { login, id } | null, rulesRepo, issuesRepo, model, options, levels } */
const how = JSON.parse(process.env.OWNER_STAND_IN ?? "{}");
const note = (file, value) => appendFileSync(join(how.dir, file), `${JSON.stringify(value)}\n`);
const json = (body, status = 200) => Response.json(body, { status });
/** Who is at GitHub, or at Google, now: the proof may change them between two sign-ins, for the ways in of Phase K. */
const now = (which, none) => (existsSync(join(how.dir, `${which}.json`)) ? JSON.parse(readFileSync(join(how.dir, `${which}.json`), "utf8")) : none);
const person = () => now("at-github", how.person);
// Made up, and not in a token's shape.
const INSTALLATION = ["ghs", "madeUp"].join("_");
const PERSON = "made-up-person-token";
const KEY = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs1", format: "pem" }).toString();

// The rules repo. On the one-button path it is the copy's own, and it lasts past a redeploy: what it holds is kept on disk.
const kept = join(how.dir, "repo.json");
const [owner, repo] = how.rulesRepo.split("/");
const gh = standInGitHub(JSON.parse(readFileSync(existsSync(kept) ? kept : join(how.dir, "seed.json"), "utf8")).files, { token: INSTALLATION, owner, repo });
// Its pull requests, listed, and merged as the owner would on GitHub's own page: the proof writes the number of one to merge.
const pulls = withPulls(gh, { token: INSTALLATION, owner, repo });
const toMerge = join(how.dir, "merge.txt");
let known = gh.messages().length;
let before = gh.files();
/** Each new commit, with the files it changed, and the repo as it is now. */
const keep = () => {
  const now = gh.files();
  const messages = gh.messages();
  if (messages.length > known) {
    const paths = [...new Set([...Object.keys(now), ...Object.keys(before)])].filter((p) => now[p] !== before[p]).sort();
    for (const message of messages.slice(0, messages.length - known).reverse()) note("commits.jsonl", { message, paths });
    known = messages.length;
    before = now;
  }
  writeFileSync(kept, JSON.stringify({ files: now }));
};

// The closed issues a race measures on: each one labeled with one of the rule's options, yes or no for the walk's Flag, and a level for its
// Rate, and saying each in its words. A line where a Flag takes an answer by itself rests on 100 cases answered that way, so there are 120 of each.
const PER = 80;
const issues = how.options.flatMap((option, k) =>
  Array.from({ length: PER }, (_, n) => {
    const at = k * PER + n;
    const [answer, level] = [at % 2 ? "no" : "yes", how.levels[at % how.levels.length]];
    return { number: 1 + at, title: `Made-up issue ${at + 1}, a ${option}`, body: `It reads as [${option}]. Asked yes or no: [[${answer}]]. Its level: [[${level}]].`, state: "closed", labels: [{ name: option }, { name: answer }, { name: level }] };
  }),
);

const real = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  const path = url.pathname;
  if (url.origin === "https://api.resend.com") {
    const body = await request.json();
    note("mail.jsonl", { to: [body.to].flat(), text: String(body.text ?? body.html ?? "") });
    return json({ id: "made-up" });
  }
  if (url.origin === "https://oauth2.googleapis.com" && path === "/token") {
    const at = Math.floor(Date.now() / 1000);
    const part = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
    // Better Auth reads this from Google itself over TLS, and so checks no signature.
    const says = { iss: "https://accounts.google.com", aud: process.env.LINES_GOOGLE_CLIENT_ID, iat: at, exp: at + 3600, email_verified: true, ...now("at-google", {}) };
    return json({ access_token: "made-up-google-token", expires_in: 3599, token_type: "Bearer", scope: "openid email profile", id_token: `${part({ alg: "RS256", kid: "made-up" })}.${part(says)}.made-up` });
  }
  if (url.origin === "https://slack.com") {
    const method = path.replace(/^\/api\//, "");
    const raw = await request.text();
    let body = {};
    try {
      body = raw.trim().startsWith("{") ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw));
    } catch {}
    note("slack.jsonl", { method, channel: body.channel ?? null, user: body.user ?? null, text: typeof body.text === "string" ? body.text : null });
    if (method === "auth.test") return json({ ok: true, team_id: "T0MADEUP", user_id: "U0BOT", bot_id: "B0BOT" });
    return json({ ok: true, channel: body.channel, ts: "1765000000.000100", message: { ts: "1765000000.000100" } });
  }
  if (url.origin === "https://github.com") {
    note("github.jsonl", `${request.method} ${url.origin}${path}`);
    if (path === "/login/oauth/access_token" && person()) return json({ access_token: PERSON, token_type: "bearer", scope: "read:user,user:email" });
    return json({ message: "Not Found" }, 404);
  }
  if (url.origin === "https://api.github.com") {
    note("github.jsonl", `${request.method} ${path}`);
    if (path === "/user" && person()) return json({ login: person().login, id: person().id, name: person().login, email: null, avatar_url: "" });
    if (path === "/user/emails" && person()) return json([{ email: `${person().login}@example.com`, primary: true, verified: true }]);
    if (path === "/app-manifests/good/conversions") return json({ slug: "lines-made-up", html_url: "https://github.com/apps/lines-made-up", client_id: "Iv23madeUp", client_secret: "made-up-app-secret", pem: KEY }, 201);
    if (path === "/app/installations") return json([{ id: 11 }]);
    if (path === "/app/installations/11/access_tokens") return json({ token: INSTALLATION, expires_at: new Date(Date.now() + 3600_000).toISOString() }, 201);
    if ([how.rulesRepo, how.issuesRepo, how.copyOwn].includes(path.replace(/^\/repos\//, "").replace(/\/installation$/, "")) && path.endsWith("/installation")) return json({ id: 11 });
    if (path === "/installation/repositories") return json({ total_count: 3, repositories: [...new Set([how.copyOwn ?? how.rulesRepo, how.rulesRepo, how.issuesRepo])].map((full_name) => ({ full_name, default_branch: "main" })) });
    if (path === `/repos/${how.issuesRepo}`) return json({ full_name: how.issuesRepo, private: false });
    if (path === `/repos/${how.issuesRepo}/issues`) return json(Number(url.searchParams.get("page") ?? "1") > 1 || url.searchParams.get("state") !== "closed" ? [] : issues);
    if (path.startsWith(`/repos/${how.rulesRepo}/`)) {
      // The App's installation writes for one with no GitHub, and a GitHub owner writes with their own sign-in: both reach the one repo.
      const token = (request.headers.get("authorization") ?? "").replace(/^(Bearer|token) /i, "");
      if (token !== INSTALLATION && token !== PERSON) return json({ message: "Bad credentials" }, 401);
      const headers = new Headers(request.headers);
      headers.set("authorization", `Bearer ${INSTALLATION}`);
      if (existsSync(toMerge)) {
        const n = Number(readFileSync(toMerge, "utf8"));
        rmSync(toMerge);
        await pulls.merge(n);
        keep();
      }
      const answered = await pulls.send(new Request(request, { headers }));
      if (request.method !== "GET") keep();
      return answered;
    }
    return json({ message: "Not Found" }, 404);
  }
  if (url.origin === "https://ai-gateway.vercel.sh") {
    note("gateway.jsonl", `${request.method} ${path}`);
    if (path === "/v1/models") return json({ data: [{ id: how.model, type: "evaluation", pricing: { input: "0.0000001", request: "0" }, zdr: "all" }] });
    if (path.endsWith("/decision-model")) {
      // The made-up model reads what the issue names, and is sure of it, each type of rule asked its own way: a Flag how likely yes is, a Rate how
      // likely each level is, and a Sort which option.
      const asked = JSON.stringify(await request.json());
      const told = (pick) => json({ answers: { pick }, model: how.model, usage: { inputTokens: 100, outputTokens: 1 }, providerMetadata: { gateway: { cost: "0" } } });
      if (/"type":"boolean"/.test(asked)) return told({ type: "boolean", probability: asked.includes("[[yes]]") ? 0.97 : 0.03 });
      if (/"type":"score"/.test(asked)) {
        const at = Math.max(0, how.levels.findIndex((l) => asked.includes(`[[${l}]]`)));
        const likely = how.levels.map((_, i) => (i === at ? 0.96 : 0.04 / (how.levels.length - 1)));
        // Its place is where its own likelihoods put it: the AI SDK refuses an answer whose two do not agree.
        return told({ type: "score", score: likely.reduce((sum, p, i) => sum + i * p, 0), probabilities: Object.fromEntries(likely.map((p, i) => [i, p])) });
      }
      const choice = how.options.find((o) => asked.includes(`[${o}]`)) ?? how.options[0];
      const probabilities = Object.fromEntries(how.options.map((o) => [o, o === choice ? 0.97 : 0.03 / (how.options.length - 1)]));
      return told({ type: "choice", choice, probabilities });
    }
    return json({ error: { message: "not in the stand-in" } }, 404);
  }
  return real(input, init);
};

// The app's peak memory, for the proof's report: a killed process runs no exit handler, so it is written as it goes.
setInterval(() => writeFileSync(join(how.dir, "app-rss.txt"), String(process.resourceUsage().maxRSS)), 1000).unref();
