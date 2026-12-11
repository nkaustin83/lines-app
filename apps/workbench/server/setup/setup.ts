// Makes the GitHub App that Sign in with GitHub needs, with the person who runs Lines, on their own machine. A page on
// this computer sends them to GitHub with a manifest. GitHub sends them back with a code that works once. The code gets
// the app's keys, and the keys go to their Vercel project.
//
// Nothing here ever prints, throws, shows, or saves a key. What went wrong is said by a variable's name, an exit code, or
// GitHub's status, and never by the words of an error from outside, which may hold a key.
import { spawn } from "node:child_process";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { type AddressInfo } from "node:net";
import { stripVTControlCharacters } from "node:util";

import { askPage, madePage, type Manifest, saidPage } from "./page.ts";

/** Runs one command. `out` is what it printed, and only for a command that was given nothing on its input. */
export type Run = (command: string, args: string[], stdin?: string) => Promise<{ code: number | null; out?: string }>;

export type SetUp = {
  /** Where Lines is, such as https://lines.example.com. */
  readonly address: string;
  /** The GitHub handle of who runs Lines: for the app's name, and the first who may sign in. */
  readonly owner: string;
  /** The organization that will own the app. Left out, the person's own account does. */
  readonly org?: string | undefined;
  /** How Lines saves a rule. Only "pr" asks GitHub for leave to open a pull request. */
  readonly via?: "commit" | "pr" | undefined;
  /** Write over keys that are already there. */
  readonly replace?: boolean | undefined;
  readonly open: (url: string) => unknown;
  readonly say: (line: string) => void;
  readonly run: Run;
  readonly fetch?: ((url: string, init: RequestInit) => Promise<Response>) | undefined;
  readonly now?: (() => number) | undefined;
  readonly random?: ((bytes: number) => Uint8Array) | undefined;
  readonly port?: number | undefined;
};

export type SetUpDone = { made: { slug: string; installUrl: string }; wrote: string[] };

/** The only error `setUpSignIn` throws on purpose. Its words are safe to show, and the lists hold names, never values. */
export class SetUpError extends Error {
  readonly wrote: readonly string[];
  readonly missed: readonly string[];
  constructor(words: string, wrote: readonly string[] = [], missed: readonly string[] = []) {
    super(words);
    this.name = "SetUpError";
    this.wrote = [...wrote];
    this.missed = [...missed];
  }
}

/** What Lines reads on Vercel, in the order they are written. The secret ones can never be read back there. */
const KEYS = {
  LINES_GITHUB_CLIENT_ID: { secret: false, fix: "It is the Client ID on that page." },
  LINES_GITHUB_CLIENT_SECRET: { secret: true, fix: "Make a new client secret on that page." },
  BETTER_AUTH_SECRET: { secret: true, fix: "GitHub has no part in this one. Make any 32 random bytes, in base64url." },
  BETTER_AUTH_URL: { secret: false, fix: "It is the address of your Lines, such as https://lines.example.com." },
  LINES_ADMINS: { secret: false, fix: "It is your own GitHub handle. A comma goes between two." },
} as const;
type Name = keyof typeof KEYS;
const NAMES = Object.keys(KEYS) as Name[];
/** Not keys, so one a person set before is left as it is, and never stops the set up. Who may sign in is never written over. */
const KEPT: Partial<Record<Name, "always" | "unless told">> = { LINES_ADMINS: "always", BETTER_AUTH_URL: "unless told" };

// GitHub's code lasts an hour. This stops first, by the clock on the wall, so a computer that slept is counted too.
const LIMIT = 55 * 60_000;
const LOOK = 10_000;

const HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-store",
  // Only this page's own origin goes to GitHub, which a form must say. It holds no path, and no state.
  "referrer-policy": "strict-origin",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action https://github.com; base-uri 'none'; frame-ancestors 'none'",
  // So closing the server never waits on a browser that keeps its line open.
  connection: "close",
};

const HANDLE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,38}$/;

/** The options, checked before anything is started. */
function checked({ address, owner, org, via }: SetUp): { origin: string; apps: string } {
  let origin = "";
  try {
    origin = new URL(address).origin;
  } catch {
    // Said below.
  }
  // Whole and exact, so a path, a name and password, a query, or http is refused and never trimmed away.
  if (!origin.startsWith("https://") || (address !== origin && address !== `${origin}/`)) throw new SetUpError("The address must be https, with nothing after the name, such as https://lines.example.com.");
  if (!HANDLE.test(owner)) throw new SetUpError("The owner must be a GitHub handle.");
  if (org !== undefined && !HANDLE.test(org)) throw new SetUpError("The organization must be a GitHub handle.");
  if (via !== undefined && via !== "commit" && via !== "pr") throw new SetUpError("A rule is saved by commit or by pr, and nothing else.");
  return { origin, apps: `https://github.com/${org === undefined ? "" : `organizations/${org}/`}settings/apps` };
}

/** What GitHub is asked to make. It asks for the least that saves a rule. */
export function manifestFor({ origin, owner, via, port }: { origin: string; owner: string; via?: "commit" | "pr" | undefined; port: number }): Manifest {
  return {
    // GitHub takes 34 characters and no more.
    name: `Lines for ${owner}`.slice(0, 34),
    url: origin,
    redirect_url: `http://127.0.0.1:${port}/made`,
    // Where Better Auth takes a sign-in back: sign-in.ts holds the same, and setup.test.ts holds the two together.
    callback_urls: [`${origin}/eve/v1/lines/auth/callback/github`],
    public: false,
    hook_attributes: { url: origin, active: false },
    // Better Auth's GitHub sign-in reads the person's email address. A manifest calls that permission emails, where GitHub's
    // REST docs call it email_addresses, which GitHub refuses here: found making the first real app, Dec 11.
    default_permissions: { contents: "write", emails: "read", metadata: "read", ...(via === "pr" ? { pull_requests: "write" as const } : {}) },
    default_events: [],
    request_oauth_on_install: false,
  };
}

/** Runs a command and keeps its exit code and nothing of an error, which may echo what the command was given. */
async function exitOf(run: Run, args: string[], stdin?: string): Promise<{ code: number | null; out: string }> {
  try {
    const { code, out = "" } = await run("vercel", args, stdin);
    return { code, out };
  } catch {
    return { code: null, out: "" };
  }
}
const exitSaid = (code: number | null) => (code === null ? "it could not be started" : `exit code ${code}`);

/** Which names there are to write. It says no before GitHub is opened, so nobody makes an app whose keys have nowhere to go. */
async function checkVercel(run: Run, replace: boolean): Promise<readonly Name[]> {
  const { code, out } = await exitOf(run, ["env", "ls", "production"]);
  if (code !== 0) throw new SetUpError(`Vercel could not list this project's variables (${exitSaid(code)}). Check that the Vercel CLI is installed, signed in, and linked to this project. Nothing was made on GitHub.`);
  // A name is the first word of its line. The rest of the line may be a value, so it is not looked at.
  const there = new Set(out.split("\n").map((line) => /^[^A-Za-z0-9_]*(\w+)/.exec(stripVTControlCharacters(line))?.[1]));
  const taken = NAMES.filter((n) => there.has(n) && !KEPT[n]);
  if (taken.length > 0 && !replace) throw new SetUpError(`Already set in this Vercel project: ${taken.join(", ")}. Lines writes over a key only when told to replace it. Nothing was made on GitHub.`);
  return NAMES.filter((n) => !(there.has(n) && (KEPT[n] === "always" || (KEPT[n] && !replace))));
}

/** What GitHub made. Every value here but `slug` and `installUrl` stays out of every word said. */
type App = { slug: string; installUrl: string; maker: string; keys: Record<Exclude<Name, "BETTER_AUTH_SECRET" | "BETTER_AUTH_URL" | "LINES_ADMINS">, string> };

/** GitHub's answer, taken only when every part is in the shape GitHub gives it, or null. */
function appOf(answer: unknown): App | null {
  if (typeof answer !== "object" || answer === null) return null;
  // GitHub sends a private key too. Nothing in Lines needs it, so it is never read.
  const { slug, client_id, client_secret, html_url, owner } = answer as Record<string, unknown>;
  const text = (v: unknown, shape: RegExp): v is string => typeof v === "string" && shape.test(v);
  if (!text(slug, /^[A-Za-z0-9][A-Za-z0-9._-]*$/) || !text(html_url, /^https:\/\/github\.com\/[A-Za-z0-9._/-]+$/)) return null;
  if (!text(client_id, /^[A-Za-z0-9._-]+$/) || !text(client_secret, /^[\x21-\x7e]+$/)) return null;
  const who = (typeof owner === "object" && owner !== null ? owner : {}) as { login?: unknown; id?: unknown };
  return {
    slug,
    // The account that made it, with GitHub's own number for it, which no one can take over as they can a handle.
    maker: typeof who.login === "string" && Number.isSafeInteger(who.id) ? `${who.login}:${String(who.id)}`.toLowerCase() : "",
    installUrl: `${html_url}/installations/new`,
    keys: { LINES_GITHUB_CLIENT_ID: client_id, LINES_GITHUB_CLIENT_SECRET: client_secret },
  };
}

/** Trades GitHub's code for the app's keys. The code works once, so there is no second try. */
async function exchange(get: NonNullable<SetUp["fetch"]>, code: string, apps: string): Promise<App> {
  const over = `If you see the app at ${apps}, delete it. Then start again.`;
  let res: Response;
  try {
    res = await get(`https://api.github.com/app-manifests/${code}/conversions`, {
      method: "POST",
      headers: { accept: "application/vnd.github+json", "x-github-api-version": "2026-03-10", "user-agent": "lines-setup" },
      // GitHub answers here itself. Following it elsewhere would send the code there.
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new SetUpError(`GitHub could not be reached, so the app's keys were not fetched. ${over}`);
  }
  if (res.status !== 201) {
    const why = res.status === 404 ? "does not know the code. It may be too old, or used already" : res.status === 422 ? "would not take the code" : `answered ${res.status}`;
    throw new SetUpError(`GitHub ${why}. The app's keys were not fetched. ${over}`);
  }
  const app = appOf(await res.json().catch(() => null));
  if (!app) throw new SetUpError(`GitHub's answer could not be read. No key was saved. ${over}`);
  return app;
}

/** What to do when some keys landed and some did not, by name. */
function missedWords(page: string, wrote: readonly string[], missed: readonly Name[], why: string): string {
  const landed = wrote.length > 0 ? `Vercel saved ${wrote.join(", ")}.` : "Vercel saved none of the keys.";
  const fixes = missed.map((n) => `${n}: ${KEYS[n].fix}`).join(" ");
  return `${why} ${landed} Still to do, in the app's settings at ${page}, and then in this project's variables on Vercel, for production. ${fixes} Then deploy again.`;
}

/** The same text or not, in the same time either way. Hashed first, so a length tells nothing. */
const same = (a: string, b: string): boolean => {
  const hash = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(hash(a), hash(b));
};

/** Sends a page, and waits until it is gone or the browser is. Never longer, so a slow browser holds nothing open. */
async function send(res: ServerResponse, status: number, html: string, more: Record<string, string> = {}): Promise<void> {
  if (res.destroyed) return;
  await new Promise<void>((done) => {
    const enough = setTimeout(done, 2_000);
    res.once("close", () => {
      clearTimeout(enough);
      done();
    });
    res.writeHead(status, { ...HEADERS, ...more });
    res.end(html);
  });
}

/** Walks the person through making the app. Resolves when its keys are on Vercel, and throws a SetUpError when not. */
export async function setUpSignIn(options: SetUp): Promise<SetUpDone> {
  const { owner, via, replace = false, open, say, run, fetch: get = (url, init) => fetch(url, init), now = Date.now, random = randomBytes } = options;
  const { origin, apps } = checked(options);
  const toWrite = await checkVercel(run, replace);

  const secret = () => Buffer.from(random(32)).toString("base64url");
  const state = secret();
  const start = now();
  const wrote: string[] = [];
  let app: { slug: string; installUrl: string } | null = null;
  // The state is good for one request. `over` stops a write from starting after the time is up.
  let spent = false;
  let over = false;

  const end = Promise.withResolvers<SetUpDone>();
  // It may fail before anything waits on it. What waits still hears it.
  end.promise.catch(() => {});

  const save = async ({ keys, maker, ...made }: App): Promise<SetUpDone> => {
    app = made;
    const handle = owner.toLowerCase();
    // With the number only when GitHub says the maker is that person: an organization's number is no person's.
    const values: Omit<Record<Name, string>, "BETTER_AUTH_SECRET"> = { ...keys, BETTER_AUTH_URL: origin, LINES_ADMINS: maker.startsWith(`${handle}:`) ? maker : handle };
    say(`GitHub made ${made.slug}. Saving its keys to Vercel.`);
    const missed: Name[] = [];
    const codes: string[] = [];
    for (const name of toWrite) {
      if (over) break;
      const args = ["env", "add", name, "production", ...(KEYS[name].secret ? ["--sensitive"] : []), ...(replace ? ["--force"] : [])];
      const { code } = await exitOf(run, args, name === "BETTER_AUTH_SECRET" ? secret() : values[name]);
      if (code === 0) wrote.push(name);
      else {
        // The rest are still tried: GitHub shows a key once, so each one saved now is one less to make again.
        missed.push(name);
        codes.push(`${name} (${exitSaid(code)})`);
      }
    }
    if (missed.length > 0) throw new SetUpError(missedWords(`${apps}/${made.slug}`, wrote, missed, `Vercel did not take ${codes.join(", ")}.`), wrote, missed);
    return { made, wrote: [...wrote] };
  };

  const late = (): SetUpError => {
    const missed = toWrite.filter((n) => !wrote.includes(n));
    const why = "The hour GitHub gives was nearly up, so this stopped.";
    if (app) return new SetUpError(missedWords(`${apps}/${app.slug}`, wrote, missed, why), wrote, missed);
    return new SetUpError(`${why} No key was saved. If you see the app at ${apps}, delete it. Then start again.`);
  };
  const isLate = () => now() - start >= LIMIT;
  const stopLate = () => {
    over = true;
    end.reject(late());
  };

  const made = async (query: URLSearchParams, res: ServerResponse): Promise<void> => {
    const one = (name: string) => (query.getAll(name).length === 1 ? (query.get(name) ?? "") : "");
    // Refused here, it goes on waiting: any web page can send a browser to this address, and none may end the set up.
    if (!same(one("state"), state) || spent) return send(res, 403, saidPage("That was not taken", "It did not come from the button on this set up's own page, or it came twice. Nothing was done with it. Go back to the first page."));
    spent = true;
    try {
      if (isLate()) throw late();
      const code = one("code");
      if (!/^[A-Za-z0-9_-]+$/.test(code)) throw new SetUpError(`GitHub's code could not be read. No key was saved. If you see the app at ${apps}, delete it. Then start again.`);
      const got = await exchange(get, code, apps);
      if (over) return;
      const done = await save(got);
      if (over) return;
      await send(res, 200, madePage(done.made.slug, done.made.installUrl));
      end.resolve(done);
    } catch (e) {
      // Any other error's words are dropped: they may hold a key.
      const said = e instanceof SetUpError ? e : new SetUpError("Something went wrong that Lines did not expect. Start again.", wrote);
      await send(res, 500, saidPage("It did not finish", said.message));
      end.reject(said);
    }
  };

  const server = createServer();
  let port = 0;
  const answer = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    // Only this computer's own names, so a web page that points its name at 127.0.0.1 reads nothing here.
    if (req.headers.host !== `127.0.0.1:${port}` && req.headers.host !== `localhost:${port}`) return send(res, 403, saidPage("Not here", "This page is only for this computer."));
    const [path, query = ""] = (req.url ?? "").split("?", 2);
    if (path !== "/" && path !== "/made") return send(res, 404, saidPage("Not found", "There is no page here."));
    if (req.method !== "GET") return send(res, 405, saidPage("Not allowed", "This page is only for looking at."), { allow: "GET" });
    if (path === "/made") return made(new URLSearchParams(query), res);
    return send(res, 200, askPage(manifestFor({ origin, owner, via, port }), `${apps}/new?state=${state}`));
  };

  let clock: NodeJS.Timeout | undefined;
  try {
    await new Promise<void>((done, fail) => {
      server.once("error", () => fail(new SetUpError("The page could not be started on this computer. Another program may have its port. Nothing was made on GitHub.")));
      server.listen(options.port ?? 0, "127.0.0.1", done);
    });
    port = (server.address() as AddressInfo).port;
    server.on("request", (req, res) => void answer(req, res).catch(() => res.destroy()));
    clock = setInterval(() => isLate() && stopLate(), LOOK);

    const url = `http://127.0.0.1:${port}/`;
    say(`Open ${url} to make your GitHub App.`);
    // A browser that will not open ends nothing: the address is already said.
    void (async () => open(url))().catch(() => {});
    return await end.promise;
  } finally {
    over = true;
    clearInterval(clock);
    await new Promise<void>((done) => {
      server.close(() => done());
      server.closeAllConnections();
    });
  }
}

/** A word that means nothing to a shell. */
const PLAIN = /^[A-Za-z0-9_-]+$/;
const TOO_LONG = 120_000;

/** Runs a command for real. What it prints is kept only when it was given nothing, so a key it echoes goes nowhere. */
export const runCommand: Run = (command, args, stdin) =>
  new Promise((done, fail) => {
    // On Windows vercel is vercel.cmd, which starts only through a shell. That is safe because every word is refused unless
    // it is plain, so none can hold a quote, a space, or an ampersand. The value is on stdin, which no shell reads.
    if (![command, ...args].every((word) => PLAIN.test(word))) return fail(new Error("That command holds a word that is not plain."));
    const stdio: ["pipe" | "ignore", "pipe" | "ignore", "ignore"] = stdin === undefined ? ["ignore", "pipe", "ignore"] : ["pipe", "ignore", "ignore"];
    // Windows looks in the current folder first. Not here, so a vercel.cmd left in a repo is never handed a key.
    const env = { ...process.env, NoDefaultCurrentDirectoryInExePath: "1" };
    const child = process.platform === "win32" ? spawn([command, ...args].join(" "), { stdio, env, shell: true, windowsHide: true }) : spawn(command, args, { stdio });
    let out = "";
    const stop = setTimeout(() => {
      child.kill();
      child.stdout?.destroy();
      child.unref();
      fail(new Error("That command took too long."));
    }, TOO_LONG);
    child.once("error", () => {
      clearTimeout(stop);
      fail(new Error("That command could not be started."));
    });
    child.once("close", (code) => {
      clearTimeout(stop);
      done(stdin === undefined ? { code, out } : { code });
    });
    child.stdout?.setEncoding("utf8").on("data", (text: string) => (out += text));
    // A command that ends before it reads is told by its exit code.
    child.stdin?.on("error", () => {}).end(stdin);
  });
