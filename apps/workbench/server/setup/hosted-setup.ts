// The setup page's routes, by Nate's order of Dec 16, Phase D: "a stranger installs Lines from the README with one Deploy button
// and one setup page in the app. No terminal. No hand-run SQL. No second deploy."
//
// D3: it asks for LINES_SETUP_CODE first, and it locks for good once an owner exists: then the code opens nothing, and only the owner
// goes on. Every route here is made with one guard, setupGuard, and every call outside goes by the one `send` it is handed, outside.ts's
// door in agents/brief.
// D4: the first person to sign in from the page, by any way that is on, holding the code's cookie, becomes the owner. The GitHub App is
// made by manifest from the page, its keys kept sealed, and installed on the rules repo from the page.
// D5: the Slack app is made from the runs lane's prefilled link; its bot token and signing secret are pasted and kept sealed; the
// repo is picked from a list. The Brief's channel is not picked here: C12, breaks 1 and 2, planning's call, it is the channel where
// the owner types @Lines and the claim's code, and the Brief keeps its id. The app asks for no scope to list channels, so nothing
// here calls conversations.list.
//
// It imports nothing that is not node's own.
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

import config from "../../../../config/owner.json" with { type: "json" };

import { appJwt, appKeyOf, installationToken, seal, unseal } from "../app-token.ts";
import { answer, bodyOf, elsewhereOf, liveBranchOf, no, ownRepoOf, type Route, type Rules } from "../hosted.ts";
import { CHECK_MS, inItsTime, NO_ANSWER } from "../no-answer.ts";
import { forgetSetting, loadSettings, placeToAsk, saveApp, savedSetting, saveOwner, saveSetting, sealApp, type SealedApp, secretIsMade, type SettingsPool } from "../settings.ts";
import { account, addressOf, AT, atHome, codeCounted, type Env, escaped, fromAnother, fromHere, kept, keeps, type Outside, ownerAccount, plainPage, sameSigner, waysOn } from "../sign-in.ts";
import { ownerGitHub } from "../owner-file.ts";
import { inTries, type Waits } from "../tries.ts";
import { asking, logged, stepOf } from "../trouble.ts";
import { hostedAppName, manifestFor } from "./manifest.ts";

export const SETUP = `${AT}/setup`;
export const SETUP_ROUTES = { state: SETUP, made: `${SETUP}/made`, repos: `${SETUP}/repos` } as const;
/** The page, and where GitHub comes back to once the App is installed. */
export const SETUP_PAGE = "/setup.html";

/** The code's cookie, for 30 minutes: when it ends, and a keyed mark of that, so no one makes one up. */
const OPEN = "lines.setup";
const OPEN_SECONDS = 30 * 60;
/** The manifest's state, for the hour GitHub gives a person to make the App and Lines to ask for its keys: docs.github.com, "Registering a GitHub App from a manifest". */
const STATE = "lines.setup-state";
/** In that cookie, in the place of who may ask for the keys: they were asked for. No one else's mark reads so, since each is 16 letters. */
const SPENT = "sent";
/** An org's name, as GitHub lets one be. */
const ORG = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
const STATE_SECONDS = 60 * 60;
/** At most 5 tries of the code from one network in 10 minutes, counted as codes are. */
const TRIES = 5;

const GITHUB_API = "https://api.github.com";
const GITHUB_HEADERS = { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "lines-setup" };

export type SetupKit = {
  readonly pool: () => SettingsPool;
  /** The Env as Vercel has it, under the saved settings: what saving and the made secret are read against. */
  readonly base: Env;
  /** Every call outside goes by this: outside.ts's door, in agents/brief. */
  readonly send: typeof fetch;
  /** The runs lane's prefilled Slack app link, for this Lines' own address. */
  readonly slackLink?: ((address: string) => string) | undefined;
  /** packages/rules, as hostedRoutes is handed it: the rules repo's reads and writes, and what lines init writes there. */
  readonly rules?: Pick<Rules, "githubRepo" | "ownerChange"> | undefined;
  readonly now?: () => number;
};

/** How long the database is asked again while it is silent: before the App's keys are asked for, and once they are here. */
const WAITS = { ask: { ms: CHECK_MS, every: 4_000, pause: 500 }, save: { ms: 18_000, every: 5_000, pause: 1_000 } };
/** For a test that has less time. */
export type Hurried = { readonly waits?: { readonly ask: Waits; readonly save: Waits } };
/** Another look at the same address may still be keeping the keys for this long. */
const KEEPING_MS = 60_000;
/**
 * An App's keys that GitHub gave and the database has not taken yet, sealed, by the state it was made under. This copy of the server alone has
 * them, so the page, looked at again, offers them to the database again. They are here and not in the routes, which are made again when a
 * setting changes.
 */
const OWED = new Map<string, { readonly app: SealedApp; readonly link: string; readonly at: number }>();
/** The states whose code this copy has sent. Two looks of one browser at the same moment may hold the same place. */
const SENT = new Set<string>();

const WORDS = {
  locked: "This Lines already has its owner.",
  noCode: "This Lines has no setup code. Its owner sets LINES_SETUP_CODE on Vercel, with the project's other variables.",
  wrongCode: "That is not this Lines' setup code. Check it, and try again.",
  tooMany: "That is 5 tries in 10 minutes from this network. Wait a while, and try again.",
  codeFirst: "Give the setup code first.",
  ownerOnly: "Only this Lines' owner goes on from here.",
  hasOwner: "This Lines has an owner already. Nothing changed.",
  signInFirst: "Sign in first, by any way that is on, and then press this again.",
  noDatabase: "This Lines could not reach its database. Look again before you press again.",
  notAPress: "That is not a press Lines knows. Nothing changed.",
  github: "GitHub could not do that just now. Nothing was kept. Try again.",
  slack: "Slack did not take that bot token. Check it, from the app's OAuth & Permissions page, and paste it again.",
} as const;

/** A keyed mark, with the secret: for the code's cookie, and to compare the code without saying how near a guess came. */
const mark = (secret: string, what: string) => createHmac("sha256", secret).update(what).digest("base64url");
/** Equal, compared in constant time; one of another length is not equal, and says nothing more. */
const same = (a: string, b: string) => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * The Brief's channel, by its id, as the Brief keeps it from the owner's claim: C12, breaks 1 and 2. A name the old picker kept reads as
 * no channel, so the page asks for the claim again, and the claim keeps the id over it.
 */
export const channelIdOf = (kept: string | undefined): string | null => (kept && /^[CG][A-Z0-9]{8,}$/.test(kept) ? kept : null);

/** What a plain page says, each sentence whole on its line where it fits one. A link stands inside its own sentence. */
type Said = string | readonly [before: string, linked: string, href: string];
const saidPage = (status: number, said: readonly Said[]): Response =>
  plainPage(status, "Not finished", `<p>${said.map((s) => `<span style="display:inline-block">${typeof s === "string" ? escaped(s) : `${escaped(s[0])}<a href="${escaped(s[2])}">${escaped(s[1])}</a>.`}</span>`).join(" ")}</p>`);
const NO_DATABASE = "This Lines could not reach its database.";
const LATER = "Reload this page in a minute.";
const SEE_LATER = "Reload this page in a minute to see.";
/** Nothing was asked of GitHub yet, so nothing is lost. */
const stillThere = (first = NO_DATABASE) => saidPage(503, [first, "Your App is made at GitHub.", "Its keys still wait there.", "They wait for one hour.", LATER]);
/** GitHub gave them, and no answer says whether they are kept. Looked at again, this page knows. */
const mayBeKept = (link: string, first = NO_DATABASE) => saidPage(503, [first, "Your App's keys may not be kept.", SEE_LATER, ["If not, ", "delete that App at GitHub", link], ["Then ", "make it again here", SETUP_PAGE]]);
const notKept = (link: string) => saidPage(500, ["Lines could not keep your App's keys.", ["", "Delete that App at GitHub", link], ["Then ", "make it again here", SETUP_PAGE]]);
const askedAlready = () => saidPage(503, ["Lines asked for your App's keys already.", "They may not be kept yet.", SEE_LATER]);
/** Where GitHub keeps the Apps of this person, or of this org. */
const appsAt = (org: string) => `https://github.com/${org ? `organizations/${org}/` : ""}settings/apps`;

export function setupRoutes(outside: Outside, kit: SetupKit & Hurried): Route[] {
  const { pool, base, send, now = Date.now } = kit;
  const env = () => outside.env;
  const secret = () => env()["BETTER_AUTH_SECRET"] ?? "";
  /**
   * Closed for good, by the orchestrator's call, Dec 16, way (b), so a copy that keeps its variables never moves to this page, Nate's
   * own among them: no setup code, or an owner named another way, by config/owner.json or LINES_ADMINS. Then every route here answers
   * only the locked line, the owner too.
   *
   * C12, break 4, way (a), planning's call: config/owner.json that names only the owner this page kept, LINES_OWNER_ACCOUNT, does not
   * close it. The repo step writes just that into the rules repo, and on the one-button path the rules repo is the copy's own, so the
   * redeploy bundles it: closed by it, the page shut on its own owner before step 5. Compared as ownRulesRepo writes it, a Lines account
   * by its id and a GitHub login by its letters, each name that is set. Any other name still closes it, and locked() still lets only the
   * kept owner through.
   */
  const closed = () => {
    const e = env();
    const names = [outside.owner === undefined ? ownerGitHub() : outside.owner, outside.ownerLines === undefined ? (config as { lines?: unknown }).lines : outside.ownerLines].filter((n): n is string => typeof n === "string" && n !== "");
    const keptOwner = ownerAccount(e);
    const named = names.length > 0 && !(keptOwner && names.every((n) => sameSigner(n, keptOwner)));
    return !e["LINES_SETUP_CODE"] || named || Boolean((e["LINES_ADMINS"] ?? "").trim());
  };
  /** Claimed from this page, or set as LINES_OWNER_ACCOUNT: locked to everyone but that owner, who finishes the steps. */
  const locked = () => closed() || Boolean(env()["LINES_OWNER_ACCOUNT"]);
  /**
   * The manifest's state, as this browser holds it: until when, for which org, and which request has the place to ask for the keys, where one
   * took it and asked nothing, or SPENT once they were asked for. Marked, so it says that the setup code was given when the App was begun.
   * That holds for the whole of GitHub's hour, and the code's own cookie may end before it.
   */
  type Begun = { readonly state: string; readonly until: number; readonly org: string; readonly by: string };
  const keepsBegun = ({ state, until, org, by }: Begun, address: string): string => {
    const all = [state, until, org, by].join(".");
    return keeps(STATE, `${all}.${mark(secret(), `setup-state:${all}`)}`, Math.max(0, until - Math.floor(now() / 1000)), address);
  };
  /** What this browser began, where it is what the address came back with. */
  const begunHere = (request: Request): Begun | null => {
    const [state = "", until = "", org = "", by = "", m = "", ...more] = (kept(request.headers, STATE) ?? "").split(".");
    const good = state && !more.length && Number(until) > now() / 1000 && same(m, mark(secret(), `setup-state:${[state, until, org, by].join(".")}`));
    return good && new URL(request.url).searchParams.get("state") === state ? { state, until: Number(until), org, by } : null;
  };
  const isOpen = (request: Request): boolean => {
    const [until, m] = (kept(request.headers, OPEN) ?? "").split(".");
    return Boolean(until && m && Number(until) > now() / 1000 && same(m, mark(secret(), `setup:${until}`)));
  };

  type Who = { open: boolean; owner: boolean; signedIn: Exclude<Awaited<ReturnType<typeof account>>, typeof NO_ANSWER> };
  /**
   * The one guard. Every route here is made with it. "code": anyone, while there is no owner. "open": the code given, while there is
   * no owner, or the owner. "owner": the owner alone. A press must come from this page, as every press in Lines must.
   */
  const setupGuard = (need: "any" | "code" | "open" | "owner", route: (request: Request, who: Who) => Promise<Response>, { fromGitHub = false, lockedSays = WORDS.locked as string, silent = () => no(503, WORDS.noDatabase) }: { fromGitHub?: boolean; lockedSays?: string; /** What is said where the database gives no answer. */ silent?: (request: Request) => Response } = {}) => async (request: Request): Promise<Response> => {
    const address = addressOf(env());
    if (!address || !atHome(request, address)) return no(404, WORDS.locked);
    // GitHub sends the browser back from its own page, so that one way back comes from another site: a GET, and its state
    // cookie, which this browser alone holds, says it began here.
    const crossOk = fromGitHub && request.method === "GET";
    if ((fromAnother(request) && !crossOk) || (request.method !== "GET" && !fromHere(request, env()))) return no(403, "That did not come from this page.");
    if ((await inItsTime(request, () => loadSettings(pool(), base)).catch(() => NO_ANSWER)) === NO_ANSWER) return silent(request);
    // Closed for good: the locked line, and nothing else, to anyone.
    if (closed()) return need === "any" ? answer(200, { locked: true, needsCode: false }) : no(403, WORDS.locked);
    const signedIn = await account(request, outside);
    if (signedIn === NO_ANSWER) return silent(request);
    const who: Who = { open: isOpen(request) || (fromGitHub && begunHere(request) !== null), owner: signedIn?.role === "owner", signedIn };
    if (need === "owner" && !who.owner) return no(locked() ? 403 : 401, WORDS.ownerOnly);
    if (need === "open" && !who.owner && (locked() || !who.open)) return no(locked() ? (lockedSays === WORDS.hasOwner ? 409 : 403) : 401, locked() ? lockedSays : WORDS.codeFirst);
    if (need === "code" && locked() && !who.owner) return no(410, WORDS.locked);
    const got = await route(request, who);
    got.headers.set("cache-control", "no-store");
    return got;
  };

  /** What the page shows. A visitor, once there is an owner, learns only that. Before, without the code, only that it is asked. */
  /** Slack's link to make the app, or null: the runs lane's maker refuses an address Slack cannot reach, such as a copy on this
   *  machine, and that is no reason for the whole page to fail. Found by prove:owner, Dec 17. */
  const linkFor = (address: string): string | null => {
    try {
      return kit.slackLink && address ? kit.slackLink(address) : null;
    } catch {
      return null;
    }
  };
  const state = setupGuard("any", async (_request, who) => {
    const e = env();
    const address = addressOf(e) ?? "";
    // Once there is an owner, anyone else learns only that, whatever cookie they hold; before, without the code, only that it is asked.
    if (!who.owner && (locked() || !who.open)) return answer(200, { locked: locked(), needsCode: !locked() });
    const app = (() => {
      try {
        const a = JSON.parse(e["LINES_GITHUB_APP"] ?? "null") as { slug?: unknown; installUrl?: unknown } | null;
        return a && typeof a.slug === "string" && typeof a.installUrl === "string" ? { slug: a.slug, installUrl: a.installUrl } : null;
      } catch {
        return null;
      }
    })();
    return answer(200, {
      locked: locked(),
      needsCode: false,
      owner: who.owner,
      signedIn: who.signedIn ? { name: who.signedIn.name, role: who.signedIn.role } : null,
      ways: waysOn(outside),
      secretMade: secretIsMade(base),
      email: Boolean(e["RESEND_API_KEY"] && e["LINES_EMAIL_FROM"]),
      app: app ?? (e["LINES_GITHUB_CLIENT_ID"] ? { slug: null, installUrl: null } : null),
      repos: { rules: e["LINES_RULES_REPO"] ?? null, brief: e["LINES_REPO"] ?? null, own: ownRepoOf(e), branch: liveBranchOf(e) },
      slack: { link: linkFor(address), token: Boolean(e["SLACK_BOT_TOKEN"]), secret: Boolean(e["SLACK_SIGNING_SECRET"]), channel: channelIdOf(e["LINES_BRIEF_CHANNEL"]) },
      slackOwner: Boolean(e["LINES_OWNER"]),
      // The morning Brief, and the time zone its 8 o'clock is in: a Vercel variable, since eve fixes a schedule's zone at build.
      morning: { on: e["LINES_MORNING"] === "1", zone: e["LINES_ZONE"] || "UTC" },
    });
  });

  /** The setup code: compared in constant time, 5 tries from one network in 10 minutes. It opens the rest for 30 minutes. */
  const code = async (request: Request): Promise<Response> => {
    const b = await bodyOf(request);
    const want = env()["LINES_SETUP_CODE"] ?? "";
    if (!want) return no(404, WORDS.noCode);
    const network = request.headers.get("x-vercel-forwarded-for") ?? request.headers.get("x-forwarded-for") ?? "";
    if (!(await codeCounted(pool, secret(), network, { what: "lines setup", most: TRIES }))) return no(429, WORDS.tooMany);
    const given = typeof b?.["code"] === "string" ? b["code"].trim() : "";
    if (!same(mark(secret(), `code:${given}`), mark(secret(), `code:${want}`))) return no(400, WORDS.wrongCode);
    const until = Math.floor(now() / 1000) + OPEN_SECONDS;
    const opened = answer(200, { open: true });
    opened.headers.append("set-cookie", keeps(OPEN, `${until}.${mark(secret(), `setup:${until}`)}`, OPEN_SECONDS, addressOf(env()) ?? ""));
    return opened;
  };

  /** Resend's key and the address codes come from, so an email-only owner needs no redeploy: agreed with the runs lane. */
  const resend = async (b: Record<string, unknown> | null): Promise<Response> => {
    const key = typeof b?.["key"] === "string" ? b["key"].trim() : "";
    const from = typeof b?.["from"] === "string" ? b["from"].trim() : "";
    if (!/^re_[A-Za-z0-9_]{8,200}$/.test(key)) return no(400, "That is not a Resend API key: it begins re_. Nothing was kept.");
    if (!/^(?:[^<>@\n]{1,80} <)?[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+>?$/.test(from) || from.includes("<") !== from.endsWith(">")) return no(400, "The address codes come from is an email address, such as Lines <sign-in@example.com>. Nothing was kept.");
    await saveSetting(pool(), base, "RESEND_API_KEY", key);
    await saveSetting(pool(), base, "LINES_EMAIL_FROM", from);
    return answer(200, { kept: true });
  };

  /** Four lowercase letters or digits, fresh each press, so a second press on the same copy asks GitHub for a fresh name too. */
  const tail = (): string => Array.from({ length: 4 }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[randomInt(36)]).join("");
  /** What the page posts to GitHub to make the App: its manifest, named for this copy, and a state this browser alone holds. */
  const manifest = (b: Record<string, unknown> | null): Response => {
    const address = addressOf(env()) ?? "";
    const org = typeof b?.["org"] === "string" && ORG.test(b["org"]) ? b["org"] : null;
    const state = randomBytes(24).toString("base64url").replace(/[^A-Za-z0-9]/g, "").slice(0, 32);
    const made = answer(200, {
      to: `${appsAt(org ?? "")}/new?state=${state}`,
      manifest: manifestFor({ origin: address, owner: org ?? "", name: hostedAppName(address, tail()), via: env()["LINES_RULES_VIA"] === "pr" ? "pr" : "commit", port: 0, back: address + SETUP_ROUTES.made, installed: address + SETUP_PAGE }),
    });
    made.headers.append("set-cookie", keepsBegun({ state, until: Math.floor(now() / 1000) + STATE_SECONDS, org: org ?? "", by: "" }, address));
    return made;
  };

  /** The first to sign in from the page, holding the code, becomes the owner, by a single insert: a second is refused. By GitHub, their number is kept with them. */
  const claim = async (who: Who): Promise<Response> => {
    if (!who.signedIn) return no(401, WORDS.signInFirst);
    if (!(await saveOwner(pool(), base, who.signedIn.handle, who.signedIn.handle === who.signedIn.github ? who.signedIn.id : null))) return no(409, WORDS.hasOwner);
    return answer(200, { owner: true });
  };

  /** The repos the App is installed on, each with its default branch. */
  const reposOf = async (): Promise<{ name: string; branch: string }[] | null> => {
    const key = await appKey();
    const clientId = env()["LINES_GITHUB_CLIENT_ID"];
    if (!key || !clientId) return null;
    const jwt = { ...GITHUB_HEADERS, authorization: `Bearer ${appJwt(clientId, key, now())}` };
    const found = await send(`${GITHUB_API}/app/installations`, { headers: jwt });
    if (!found.ok) return null;
    const all: { name: string; branch: string }[] = [];
    for (const i of ((await found.json()) as { id?: unknown }[]).slice(0, 10)) {
      if (typeof i.id !== "number") continue;
      const t = await send(`${GITHUB_API}/app/installations/${i.id}/access_tokens`, { method: "POST", headers: { ...jwt, "content-type": "application/json" }, body: "{}" });
      const { token } = (t.ok ? await t.json() : {}) as { token?: unknown };
      if (typeof token !== "string") continue;
      const r = await send(`${GITHUB_API}/installation/repositories?per_page=100`, { headers: { ...GITHUB_HEADERS, authorization: `Bearer ${token}` } });
      const { repositories = [] } = (r.ok ? await r.json() : {}) as { repositories?: { full_name?: unknown; default_branch?: unknown }[] };
      for (const x of repositories) if (typeof x.full_name === "string") all.push({ name: x.full_name, branch: typeof x.default_branch === "string" ? x.default_branch : "main" });
    }
    return all;
  };
  /** The App's key, unsealed, as C6 keeps it. */
  const appKey = async (): Promise<string | null> => {
    const [row] = (await pool().query(`select "sealed" from "lines_app" where "id" = 'app'`)).rows;
    return typeof row?.["sealed"] === "string" ? unseal(secret(), row["sealed"]) : null;
  };

  /**
   * Writes into the rules repo what lines init writes, by packages/rules' own ownerChange, in one commit by Lines' App: the owner's
   * config/owner.json, and the Brief's list when the repo holds it. Null when it is written, or there was nothing to write; else the
   * answer to give, with nothing kept.
   */
  const ownRulesRepo = async (full: string, branch: string): Promise<Response | null> => {
    const owner = ownerAccount(env());
    const change = kit.rules?.ownerChange;
    if (!owner || !change || !kit.rules) return no(409, "This Lines cannot write its owner into the rules repo yet, so nothing was kept.");
    const [o = "", r = ""] = full.split("/");
    const token = await installationToken(env(), pool as never, { owner: o, repo: r }, { send }).catch(() => null);
    if (!token) return no(502, WORDS.github);
    const repo = kit.rules.githubRepo({ token, owner: o, repo: r, branch, ...(env()["LINES_RULES_VIA"] === "pr" ? { pullRequest: true } : {}) });
    const { files, at } = await repo.read();
    // Their GitHub login when they came by GitHub; else their Lines account, which is how their yes is written.
    const who = owner.startsWith("lines:") ? { github: null, lines: owner } : { github: owner };
    const got = await change(files, who);
    if (!got.ok) return got.same ? null : no(409, `${got.why} Nothing was kept.`);
    await repo.write({ ok: true, files: got.files, message: got.message }, at);
    return null;
  };

  const press = async (request: Request): Promise<Response> => {
    const b = await bodyOf(request);
    const what = b?.["do"];
    if (what === "code") return setupGuard("code", (r) => code(r))(new Request(request.url, { method: "POST", headers: request.headers, body: JSON.stringify(b) }));
    const as: Record<string, "open" | "owner"> = { resend: "open", manifest: "open", claim: "open", repo: "owner", slack: "owner", "slack-owner": "owner", morning: "owner" };
    const need = typeof what === "string" ? as[what] : undefined;
    if (!need) return no(400, WORDS.notAPress);
    return setupGuard(need, async (_r, who) => {
      try {
        if (what === "resend") return await resend(b);
        if (what === "manifest") return manifest(b);
        if (what === "claim") return await claim(who);
        if (what === "repo") {
          const repos = await reposOf();
          if (!repos) return no(502, WORDS.github);
          // A Lines runs only the rules in its own repo, on the branch that goes live, so it offers nothing else: planning's answer in Nate's
          // order of Dec 19, item 21. A copy that keeps them elsewhere already is left as it is, and only the Brief's repo is picked. Where
          // Vercel does not say which repo is its own, as on a deploy from a folder, the owner says it, as before.
          const own = ownRepoOf(env());
          const at = elsewhereOf(env())?.kept ?? own ?? (typeof b?.["rules"] === "string" ? b["rules"] : "");
          const same = (x: string, y: unknown) => typeof y === "string" && x.toLowerCase() === y.toLowerCase();
          if (b?.["rules"] !== undefined && !same(at, b["rules"])) return no(400, `Your rules are kept in ${at}, and this page keeps them nowhere else. Nothing was kept.`);
          const found = repos.find((x) => same(x.name, at));
          const rules = found && { ...found, branch: own && same(own, at) ? (liveBranchOf(env()) ?? found.branch) : (elsewhereOf(env()) && env()["LINES_RULES_BRANCH"]) || found.branch };
          const brief = b?.["brief"] === undefined ? rules : repos.find((x) => x.name === b?.["brief"]);
          if (!rules || !brief) return no(400, "Pick a repo the App is installed on. Nothing was kept.");
          // What lines init does, the page does here, D4: the rules repo names its owner, so their yes counts there. Read first; a
          // repo that names someone else is refused, and nothing is kept. The repos are kept first, so the way out to GitHub knows the
          // rules repo is this one, which need not be the copy's own: planning's call, Dec 17, found by prove:owner. A write that is
          // refused, or fails, puts back what was kept before, so nothing is kept.
          const names = ["LINES_RULES_REPO", "LINES_RULES_BRANCH", "LINES_REPO"] as const;
          const was = await Promise.all(names.map((n) => savedSetting(pool(), base, n)));
          const keep = async (values: readonly (string | undefined)[]) => {
            for (const [k, n] of names.entries()) {
              const v = values[k];
              await (v === undefined ? forgetSetting(pool(), base, n) : saveSetting(pool(), base, n, v));
            }
          };
          await keep([rules.name, rules.branch, brief.name]);
          const owned = await ownRulesRepo(rules.name, rules.branch).catch(() => no(502, WORDS.github));
          if (owned) {
            await keep(was);
            return owned;
          }
          return answer(200, { kept: true });
        }
        if (what === "slack") {
          const token = typeof b?.["token"] === "string" ? b["token"].trim() : "";
          const signing = typeof b?.["secret"] === "string" ? b["secret"].trim() : "";
          if (!/^xoxb-[A-Za-z0-9-]{10,250}$/.test(token)) return no(400, "That is not a bot token: it begins xoxb-. Nothing was kept.");
          if (!/^[a-f0-9]{32}$/.test(signing)) return no(400, "That is not a signing secret: Slack's are 32 letters and digits, on the app's Basic Information page. Nothing was kept.");
          const t = await send("https://slack.com/api/auth.test", { method: "POST", headers: { authorization: `Bearer ${token}` } });
          const ok = t.ok && ((await t.json()) as { ok?: unknown }).ok === true;
          if (!ok) return no(400, WORDS.slack);
          await saveSetting(pool(), base, "SLACK_BOT_TOKEN", token);
          await saveSetting(pool(), base, "SLACK_SIGNING_SECRET", signing);
          return answer(200, { kept: true });
        }
        if (what === "morning") {
          if (typeof b?.["on"] !== "boolean") return no(400, WORDS.notAPress);
          await saveSetting(pool(), base, "LINES_MORNING", b["on"] ? "1" : "");
          return answer(200, { kept: true });
        }
        if (what === "slack-owner") {
          // The owner's Slack identity, by a claim the runs lane's Brief reads, agreed Dec 16: a 6-digit code, kept as the base64url
          // SHA-256 of its digits, for 30 minutes. The owner types @Lines and the code in the Brief's channel, and the Brief keeps
          // who typed it as LINES_OWNER. Three wrong tries end it, and the page makes a new one. With no channel kept yet, the channel
          // it is typed in becomes the Brief's, C12, breaks 1 and 2: so it needs Slack connected, and no channel first. Each press
          // makes a fresh code and ends the one before, since only the newest hash is kept; the page says when it ends, by `until`,
          // in the owner's own clock, and offers New code: Nate's order of Dec 17, part 2.
          const e = env();
          if (e["LINES_OWNER"]) return no(409, "The Brief knows its owner in Slack already. Nothing changed.");
          if (!e["SLACK_BOT_TOKEN"] || !e["SLACK_SIGNING_SECRET"]) return no(409, "Keep the Slack app's bot token and signing secret first.");
          const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
          const hash = createHash("sha256").update(code, "ascii").digest("base64url");
          const until = new Date(now() + 30 * 60_000).toISOString();
          await saveSetting(pool(), base, "LINES_OWNER_CLAIM", JSON.stringify({ hash, until }));
          const where = channelIdOf(env()["LINES_BRIEF_CHANNEL"]) ? "In your Brief's channel" : "In the channel where the Brief should post";
          return answer(200, { code, until, say: `${where}, type @Lines and then this code.` });
        }
        return no(400, WORDS.notAPress);
      } catch {
        return no(503, WORDS.noDatabase);
      }
    }, what === "claim" ? { lockedSays: WORDS.hasOwner } : {})(request);
  };

  /** The state in an address, as it is kept beside an App: never as it was. */
  const idOf = (request: Request): string => createHash("sha256").update(new URL(request.url).searchParams.get("state") ?? "").digest("base64url");
  /** The state the App that is kept was made under. */
  const keptId = async (): Promise<unknown> => {
    try {
      return (JSON.parse((await savedSetting(pool(), base, "LINES_GITHUB_APP")) ?? "null") as { id?: unknown } | null)?.id;
    } catch {
      return undefined;
    }
  };
  /**
   * Where GitHub sends the browser with the code that makes the App: its keys, the private key too, kept sealed.
   *
   * GitHub gives them once, and does not say whether its code works twice, so the code is sent once, and only when the database has just
   * answered. The page can be looked at again at every step. Where nothing was asked of GitHub, that begins again. Where the keys are kept, it
   * goes on to the setup page. Where they are not, it says so, and where to delete that App.
   */
  const made = setupGuard("open", async (request) => {
    const address = addressOf(env()) ?? "";
    const code = new URL(request.url).searchParams.get("code") ?? "";
    const begun = /^[A-Za-z0-9_-]{1,100}$/.test(code) ? begunHere(request) : null;
    const id = idOf(request);
    const step = stepOf(request, "");
    const back = (why: string | null) => {
      const r = new Response(null, { status: 302, headers: { location: `${SETUP_PAGE}${why ? `?trouble=${why}` : ""}`, "cache-control": "no-store" } });
      r.headers.append("set-cookie", keeps(STATE, "", 0, address));
      return r;
    };
    /**
     * What is said once the code was sent: this browser's cookie says so from then on, since another copy of the server knows nothing of it,
     * and may not say that the keys still wait. An answer that is lost on the way marks nothing. So a look after it, at another copy while the
     * database is still silent, can say that they wait. That is rare, and the first look that the database answers puts it right.
     */
    const sent = (said: Response): Response => {
      if (begun) said.headers.append("set-cookie", keepsBegun({ ...begun, by: SPENT }, address));
      return said;
    };
    /** Offers the database the keys this copy has, for as long as a person can be asked to wait. */
    const keep = async (): Promise<Response> => {
      const { app, link } = OWED.get(id)!;
      step.doing = "keep-the-app";
      try {
        await inTries(() => asking("the database", () => saveApp(pool(), base, app)), (kit.waits ?? WAITS).save);
      } catch (e) {
        return sent(logged(e, step).silent ? mayBeKept(link) : notKept(link));
      }
      OWED.delete(id);
      return back(null);
    };
    if (OWED.has(id)) return await keep();

    // A small question first, asked again while the database is silent: whether these keys are kept already, and if not, the place to ask for them.
    /** Whether the code was sent, as this browser or this copy knows it. Asked after each wait: another look may have sent it meanwhile. */
    const spent = () => begun?.by === SPENT || SENT.has(id);
    const by = begun?.by || randomBytes(12).toString("base64url");
    let place: Awaited<ReturnType<typeof placeToAsk>> | "kept" | "not begun here";
    try {
      step.doing = "ask-before-the-code";
      const got = await inItsTime(request, () =>
        inTries(
          () =>
            asking("the database", async () => {
              await loadSettings(pool(), base, { fresh: true });
              return (await keptId()) === id ? "kept" : begun ? await placeToAsk(pool(), id, by, now()) : "not begun here";
            }),
          (kit.waits ?? WAITS).ask,
        ),
      );
      if (got === NO_ANSWER) throw Object.assign(new Error("Late."), { code: "ETIMEDOUT" });
      place = got;
    } catch (e) {
      const { silent } = logged(e, step);
      const first = silent ? NO_DATABASE : "Lines could not do that.";
      if (!begun) return saidPage(503, [first, LATER]);
      if (spent()) return sent(mayBeKept(appsAt(begun.org), first));
      // The place may have been taken though its answer was lost. This browser keeps it, and nothing was asked of GitHub.
      const wait = stillThere(first);
      wait.headers.append("set-cookie", keepsBegun({ ...begun, by }, address));
      return wait;
    }
    if (place === "kept") return back(null);
    if (place === "not begun here" || !begun) return back("state");
    if (place.by !== by || spent()) return now() - place.at < KEEPING_MS ? askedAlready() : sent(notKept(appsAt(begun.org)));

    SENT.add(id);
    const got = await send(`${GITHUB_API}/app-manifests/${code}/conversions`, { method: "POST", headers: GITHUB_HEADERS, redirect: "error" }).catch(() => null);
    if (got?.status !== 201) return back("github");
    const app = (await got.json().catch(() => null)) as { slug?: unknown; html_url?: unknown; client_id?: unknown; client_secret?: unknown; pem?: unknown } | null;
    const key = appKeyOf(app?.pem);
    if (!app || typeof app.slug !== "string" || typeof app.html_url !== "string" || !/^https:\/\/github\.com\//.test(app.html_url) || typeof app.client_id !== "string" || typeof app.client_secret !== "string" || !key) return back("github");
    for (const [old, { at }] of OWED) if (now() - at > STATE_SECONDS * 1000) OWED.delete(old);
    const sealed = sealApp(base, key, [["LINES_GITHUB_CLIENT_ID", app.client_id], ["LINES_GITHUB_CLIENT_SECRET", app.client_secret], ["LINES_GITHUB_APP", JSON.stringify({ slug: app.slug, installUrl: `${app.html_url}/installations/new`, id })]]);
    OWED.set(id, { app: sealed, link: `${appsAt(begun.org)}/${encodeURIComponent(app.slug)}/advanced`, at: now() });
    return await keep();
  }, {
    fromGitHub: true,
    // Before the settings are read, no one can say who asks. What is said goes by what this browser and this copy hold.
    silent: (request) => {
      const id = idOf(request);
      const owed = OWED.get(id);
      if (owed) return mayBeKept(owed.link);
      const [state, , org = "", by] = (kept(request.headers, STATE) ?? "").split(".");
      if (!state || state !== new URL(request.url).searchParams.get("state")) return saidPage(503, [NO_DATABASE, LATER]);
      // No one has looked at the cookie's mark here, so its org goes into a link only where it is a name.
      return by === SPENT || SENT.has(id) ? mayBeKept(appsAt(ORG.test(org) ? org : "")) : stillThere();
    },
  });

  const repos = setupGuard("owner", async () => {
    const r = await reposOf().catch(() => null);
    return r ? answer(200, { repos: r }) : no(502, WORDS.github);
  });

  return [
    { method: "GET", path: SETUP_ROUTES.state, handler: state },
    { method: "POST", path: SETUP_ROUTES.state, handler: press },
    { method: "GET", path: SETUP_ROUTES.made, handler: made },
    { method: "GET", path: SETUP_ROUTES.repos, handler: repos },
  ];
}
