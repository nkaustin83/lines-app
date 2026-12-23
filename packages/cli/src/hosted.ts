// Reading a hosted Lines from the terminal, by Nate's Pick 2 of Dec 20, 2026: "by an Allow in the browser, with a grant that only reads. It
// cannot ask a rule, give a yes, or change anything. It ends in Settings, Integrations." The person presses Allow on their own Lines, in
// their own browser. What comes back is kept in one file of theirs, and is sent to that Lines and nowhere else. It is never said, never
// shown, and never put in an error. Every read is a GET.
import { createHash, randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { hostname } from "node:os";
import { dirname, join, resolve } from "node:path";

import { formOf, READ_VERSION, ReadAsksSchema, ReadBriefSchema, ReadRefusedSchema, ReadRulesSchema, type ReadAsks, type ReadBrief, type ReadRules } from "@eve-lines/shapes";
import type { Read, Remote, Row, Source, WallRule } from "@eve-lines/watch/wall";

const TYPES = { sort: "Sort", flag: "Flag", rate: "Rate" } as const;

const AUTH = "/eve/v1/lines/auth/oauth2";
const READ = "/eve/v1/lines/read";
const SCOPE = "lines.read offline_access";
/** This app's name at every Lines. Each one knows it, what it may do, and its way back, so no file anywhere has to say so. The orchestrator's, Dec 20, 2026. */
const CLIENT = "lines-terminal";
/** How long it waits for the person to press Allow. Some refusals are said on a page in the browser, and nothing comes back here. */
export const WAIT_MS = 5 * 60_000;
/** One question waits this long for its answer. */
const ANSWER_MS = 10_000;
/** A change of tokens is one question, and one more where the answer was lost, so a lock older than this was left by a stop. */
export const LOCK_STALE_MS = 3 * ANSWER_MS;
/** A token this near its end is changed for a new one first. */
const NEAR_MS = 60_000;

type Env = Readonly<Record<string, string | undefined>>;
interface Kept {
  readonly version: 1;
  /** The one Lines it is for. */
  readonly origin: string;
  readonly access: string;
  readonly refresh: string;
  readonly ends: number;
}

/**
 * The person's own settings folder, on this machine: %LOCALAPPDATA%\\lines on Windows, since %APPDATA% may be copied to a company's server
 * and on to their other computers, and ~/.config/lines elsewhere. One file for each Lines.
 */
export function keptAt(origin: string, env: Env, platform: string = process.platform): string | null {
  const home = platform === "win32" ? env["LOCALAPPDATA"] : (env["XDG_CONFIG_HOME"] ?? (env["HOME"] ? join(env["HOME"], ".config") : undefined));
  return home ? join(home, "lines", `read-${new URL(origin).host.replace(/[^a-z0-9.-]/gi, "_")}.json`) : null;
}
/** Whether a place is inside a repo, however deep: a token there could be pushed. */
export function inRepo(path: string): boolean {
  for (let at = resolve(dirname(path)); ; at = dirname(at)) {
    if (existsSync(join(at, ".git"))) return true;
    if (dirname(at) === at) return false;
  }
}

/** Whether the window that wrote this lock is gone. One on another computer, over a shared folder, cannot be known from here. */
function holderGone(lock: string): boolean {
  try {
    const [host, pid] = readFileSync(lock, "utf8").split(" ");
    if (host !== hostname() || !/^\d+$/.test(pid ?? "")) return false;
    process.kill(Number(pid), 0);
    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ESRCH";
  }
}

/** What went wrong, in words fit to show, and which kind it is. It never holds a token, or a word the server did not mean to be shown. */
export class HostedError extends Error {
  override readonly name = "HostedError";
  /** Its words may be shown. The screens show no other error's. */
  readonly fit = true;
  readonly kind: "ended" | "waits" | "unread" | "older" | "not-connected" | "given-up" | "place";
  constructor(kind: HostedError["kind"], words: string) {
    super(words);
    this.kind = kind;
  }
}
const TOO_OLD = "This Lines is too old to be read from here, or sign-in is not set up on it.";
const STOPPED = "It stopped before your browser opened, so nothing is connected. Press c to try again.";
const ENDED = "This connection ended, or is not valid any more. Press c to connect again.";

export interface Deps {
  readonly fetch: typeof fetch;
  readonly now: () => number;
  /** Opens a page in the person's own browser, and says whether the system took it. */
  readonly open: (address: string) => boolean;
  readonly env: Env;
  readonly platform?: string;
}

/**
 * Once the screen is left, nothing that only reads is waited for, so the prompt comes back at once. A change of tokens is never cut short:
 * Lines may have made it already, and the old one sent again later ends the whole grant.
 */
export const untilLeft = (send: typeof fetch, left: AbortSignal): typeof fetch => (at, how) => send(at, how?.method === "POST" ? how : { ...how, signal: AbortSignal.any([left, ...(how?.signal ? [how.signal] : [])]) });

export class Hosted {
  readonly origin: string;
  readonly #deps: Deps;
  readonly #file: string;
  #going: Promise<Kept> | null = null;

  constructor(origin: string, deps: Deps) {
    this.origin = origin;
    this.#deps = deps;
    const file = keptAt(origin, deps.env, deps.platform);
    if (file === null) throw new HostedError("place", "This machine names no settings folder of yours, so there is nowhere to keep a connection.");
    this.#file = file;
  }
  /** Where the connection is kept, for the person to read. */
  get file(): string {
    return this.#file;
  }

  #kept(): Kept | null {
    try {
      const k = JSON.parse(readFileSync(this.#file, "utf8")) as Kept;
      return k.version === 1 && k.origin === this.origin && typeof k.access === "string" && typeof k.refresh === "string" ? k : null;
    } catch {
      return null;
    }
  }
  get connected(): boolean {
    return this.#kept() !== null;
  }
  #keep(k: Kept): void {
    if (inRepo(this.#file)) throw new HostedError("place", `${dirname(this.#file)} is inside a repo, so no connection is kept there.`);
    mkdirSync(dirname(this.#file), { recursive: true, mode: 0o700 });
    writeFileSync(`${this.#file}.new`, JSON.stringify(k), { mode: 0o600 });
    chmodSync(`${this.#file}.new`, 0o600);
    renameSync(`${this.#file}.new`, this.#file);
  }
  /** Takes the connection off this machine: its own file alone. The grant itself ends in Settings, Integrations, and then on every computer of theirs. */
  forget(): void {
    rmSync(this.#file, { force: true });
  }

  async #trade(form: Record<string, string>): Promise<Kept | "refused"> {
    let r: Response;
    try {
      r = await this.#deps.fetch(`${this.origin}${AUTH}/token`, { method: "POST", redirect: "error", signal: AbortSignal.timeout(ANSWER_MS), headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ ...form, client_id: CLIENT, resource: `${this.origin}${READ}` }) });
    } catch {
      throw new HostedError("unread", `${new URL(this.origin).host} did not answer.`);
    }
    if (r.status >= 500) throw new HostedError("unread", `${new URL(this.origin).host} could not answer just now.`);
    const got = (await r.json().catch(() => null)) as { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown; scope?: unknown } | null;
    if (!r.ok || typeof got?.access_token !== "string" || typeof got.refresh_token !== "string") return "refused";
    // Nothing more than reading is ever kept, whatever was sent.
    if (typeof got.scope === "string" && got.scope.split(" ").some((s) => !SCOPE.split(" ").includes(s))) return "refused";
    return { version: 1, origin: this.origin, access: got.access_token, refresh: got.refresh_token, ends: this.#deps.now() + (typeof got.expires_in === "number" ? got.expires_in : 3600) * 1000 };
  }

  /** Whether this Lines can be read at all, before a browser opens for nothing. With no token one that can says "ended". */
  async #readable(stop?: AbortSignal): Promise<void> {
    let status: number;
    try {
      ({ status } = await this.#deps.fetch(`${this.origin}${READ}/rules`, { redirect: "error", signal: AbortSignal.any([AbortSignal.timeout(ANSWER_MS), ...(stop ? [stop] : [])]) }));
    } catch {
      if (stop?.aborted) throw new HostedError("given-up", STOPPED);
      throw new HostedError("unread", `${new URL(this.origin).host} did not answer.`);
    }
    if (status === 404) throw new HostedError("older", TOO_OLD);
    if (status !== 401) throw new HostedError("unread", `${new URL(this.origin).host} could not answer just now.`);
  }

  /** Opens Lines in the person's browser, waits for their Allow, and keeps what comes back. `told` hears when the browser is open. */
  async connect(told: () => void = () => {}, stop?: AbortSignal): Promise<void> {
    if (inRepo(this.#file)) throw new HostedError("place", `${dirname(this.#file)} is inside a repo, so no connection is kept there.`);
    await this.#readable(stop);
    // It was stopped, or the app was left, before the browser opened: so it does not open.
    if (stop?.aborted) throw new HostedError("given-up", STOPPED);
    const [verifier, state] = [randomBytes(32).toString("base64url"), randomBytes(16).toString("base64url")];
    const page = (words: string) => `<!doctype html><meta charset="utf-8"><title>Lines</title><p style="font:16px system-ui;margin:3em">${words}</p>`;
    let heard: (code: string | null) => void = () => {};
    const back = new Promise<string | null>((done) => (heard = done));
    const server = createServer((request, response) => {
      const url = new URL(request.url ?? "/", "http://localhost");
      // Only an answer to this very question counts. Any other page that knocks is told nothing.
      const ours = request.method === "GET" && url.pathname === "/callback" && url.searchParams.get("state") === state;
      response.writeHead(ours ? 200 : 404, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      const code = url.searchParams.get("code");
      response.end(page(!ours ? "Nothing is here." : code ? "Lines in your terminal may read now. You can close this page." : "Nothing was allowed. You can close this page."));
      if (ours) heard(code);
    });
    // This machine alone can reach it.
    await new Promise<void>((ready, failed) => server.once("error", failed).listen(0, "127.0.0.1", ready));
    const port = (server.address() as { port: number }).port;
    // Each Lines knows the way back as http://localhost/callback, at any port. The name must be that very one.
    const redirect = `http://localhost:${port}/callback`;
    const q = new URLSearchParams({ response_type: "code", client_id: CLIENT, redirect_uri: redirect, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256", scope: SCOPE, state, resource: `${this.origin}${READ}` });
    const late = setTimeout(() => heard("late"), WAIT_MS);
    const stopped = () => heard("stopped");
    stop?.addEventListener("abort", stopped, { once: true });
    try {
      // It may have been stopped while this machine made ready to hear the answer, and a listener put on after a stop is never called.
      if (stop?.aborted) throw new HostedError("given-up", STOPPED);
      if (!this.#deps.open(`${this.origin}${AUTH}/authorize?${q}`)) throw new HostedError("given-up", "Your browser could not be opened. Connecting needs a browser on this machine.");
      told();
      const code = await back;
      if (code === null) throw new HostedError("given-up", "Nothing was allowed, so nothing is connected. Press c to try again.");
      if (code === "stopped") throw new HostedError("given-up", "You stopped the wait. If your browser says Not connected, read why there. Press c to try again.");
      if (code === "late") throw new HostedError("given-up", "No Allow came, so it stopped waiting. If your browser says Not connected, read why there. Press c to try again.");
      const got = await this.#trade({ grant_type: "authorization_code", code, redirect_uri: redirect, code_verifier: verifier });
      if (got === "refused") throw new HostedError("given-up", "Lines did not take the answer from your browser. Press c to try again.");
      this.#keep(got);
    } finally {
      clearTimeout(late);
      stop?.removeEventListener("abort", stopped);
      server.closeAllConnections();
      server.close();
    }
  }

  /** Holds the file for one change, against every other window of this app. A refresh token used twice can end the whole grant. */
  async #alone<T>(change: () => Promise<T>): Promise<T> {
    const lock = `${this.#file}.lock`;
    for (const from = Date.now(); ; ) {
      try {
        writeFileSync(lock, `${hostname()} ${process.pid}`, { flag: "wx", mode: 0o600 });
        break;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw new HostedError("place", `${dirname(this.#file)} cannot be written.`);
        const age = Date.now() - (statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
        if (age > LOCK_STALE_MS || holderGone(lock)) rmSync(lock, { force: true });
        else if (Date.now() - from > LOCK_STALE_MS) throw new HostedError("unread", "Another window is busy with this connection. It tries again.");
        else await new Promise((done) => setTimeout(done, 50));
      }
    }
    try {
      return await change();
    } finally {
      rmSync(lock, { force: true });
    }
  }

  /**
   * A new token for the old one, once between every read and every window. Lines takes a refresh token once. Sent again within half a minute
   * it gives the same answer, so a lost one is asked for again at once. Sent later it ends the whole grant, on every computer of the
   * person's. So the file is held, looked at again first, and written before the new token is used. Seen by the workbench, Dec 20, 2026.
   */
  #again(k: Kept): Promise<Kept> {
    return (this.#going ??= this.#alone(async () => {
      // Where the other window did it while this one waited, what it kept is the one that counts.
      const now = this.#kept();
      if (now === null) throw new HostedError("ended", ENDED);
      if (now.refresh !== k.refresh) return now;
      const form = { grant_type: "refresh_token", refresh_token: k.refresh };
      const got = await this.#trade(form).catch(() => this.#trade(form));
      if (got === "refused") {
        this.forget();
        throw new HostedError("ended", ENDED);
      }
      this.#keep(got);
      return got;
    }).finally(() => {
      this.#going = null;
    }));
  }

  async #get<T extends { readonly version: number }>(path: string, shape: { safeParse(v: unknown): { success: true; data: T } | { success: false } }, retried = false): Promise<T> {
    let k = this.#kept();
    if (k === null) throw new HostedError("not-connected", "Not connected yet. Press c to connect.");
    if (k.ends - this.#deps.now() < NEAR_MS) k = await this.#again(k);
    let r: Response;
    try {
      r = await this.#deps.fetch(`${this.origin}${READ}${path}`, { redirect: "error", signal: AbortSignal.timeout(ANSWER_MS), headers: { authorization: `Bearer ${k.access}`, accept: "application/json" } });
    } catch {
      throw new HostedError("unread", `${new URL(this.origin).host} did not answer. It tries again.`);
    }
    const body: unknown = await r.json().catch(() => null);
    if (r.ok) {
      const read = shape.safeParse(body);
      if (read.success) return read.data;
      throw new HostedError("older", (body as { version?: unknown } | null)?.version === READ_VERSION ? "This Lines answered in a way this app cannot read." : "This app and this Lines are of two ages. Bring the older one up to date.");
    }
    const said = ReadRefusedSchema.safeParse(body);
    const refused = said.success ? said.data.refused : null;
    if (refused === "ended") {
      // Said alike for a token that ran out and an Allow that ended, so it is changed for a new one once, and then believed.
      if (retried) {
        this.forget();
        throw new HostedError("ended", ENDED);
      }
      await this.#again(k);
      return await this.#get(path, shape, true);
    }
    if (refused === "waits") throw new HostedError("waits", "Your account waits for the owner's yes.");
    if (refused === "after") throw new Again();
    if (r.status === 404) throw new HostedError("older", TOO_OLD);
    throw new HostedError("unread", `${new URL(this.origin).host} could not be read just now. It tries again.`);
  }
  rules(): Promise<ReadRules> {
    return this.#get("/rules", ReadRulesSchema);
  }
  brief(): Promise<ReadBrief> {
    return this.#get("/brief", ReadBriefSchema);
  }
  /** The asks after one, or from a moment, whole: one answer holds five hundred at the most. */
  async asks(since: { readonly after: string } | { readonly from: number }): Promise<{ readonly built: string | null; readonly asks: ReadAsks["asks"] }> {
    const all: ReadAsks["asks"] = [];
    let q = "after" in since ? `after=${encodeURIComponent(since.after)}` : `from=${encodeURIComponent(new Date(since.from).toISOString())}`;
    for (;;) {
      const got = await this.#get(`/asks?${q}`, ReadAsksSchema);
      all.push(...got.asks);
      const last = got.asks.at(-1);
      if (!got.more || last === undefined) return { built: got.built, asks: all };
      q = `after=${encodeURIComponent(last.id)}`;
    }
  }
}
/** The place to go on from is gone, so the asks are read again from a time. */
export class Again extends Error {
  override readonly name = "Again";
}

/** How often the last Brief is read again, where nothing else says that something changed. */
const BRIEF_MS = 3 * 60_000;
/**
 * A hosted Lines as the pit wall's source. Each read is one question, for the asks. The rules are read at the start and when a deploy ends,
 * and the Brief then and every few minutes. `midnight` is where this person's day begins, or the half hour before where that is earlier.
 */
export function hostedSource(hosted: Hosted, now: () => number, midnight: (now: number) => number): Source {
  let last: string | null = null;
  let built: string | null | undefined;
  let rules: readonly WallRule[] = [];
  let briefAt = -Infinity;
  return async (): Promise<Read> => {
    const from = () => hosted.asks({ from: midnight(now()) });
    const got = last === null ? await from() : await hosted.asks({ after: last }).catch((error: unknown) => { if (error instanceof Again) return from(); throw error; });
    const changed = built === undefined || got.built !== built;
    if (changed) rules = (await hosted.rules()).rules.map(({ rule, lines }) => ({ id: rule.id, type: TYPES[formOf(rule)], state: lines.length ? ("signed" as const) : ("no line" as const), model: lines[0]?.model ?? null }));
    const again = changed || now() - briefAt >= BRIEF_MS;
    const brief = again ? await hosted.brief() : undefined;
    if (again) briefAt = now();
    built = got.built;
    last = got.asks.at(-1)?.id ?? last;
    return {
      rules,
      ...(brief ? { brief } : {}),
      rows: got.asks.map((a): Row => ({ id: a.id, at: Date.parse(a.at), from: `${a.application ?? (a.way === "key" ? "a key" : "an application")}${a.by ? `, ${a.by}` : ""}`, rule: a.rule, model: a.model, ended: a.outcome, costUsd: a.costUsd })),
    };
  };
}

/**
 * A hosted Lines for the app's screens: its source, which is the folder's alone until it is connected, and the key that connects. `folder`
 * gives what this copy's own files hold. Sign reads them either way, since a race is kept there.
 */
export function hostedWall(hosted: Hosted, folder: Source, now: () => number, midnight: (now: number) => number): { readonly source: Source; readonly remote: Remote } {
  let reads: Source | null = null;
  let said: ReturnType<Remote["said"]> = null;
  return {
    source: async (after) => {
      const own = await folder(null);
      if (!hosted.connected) {
        reads = null;
        return own;
      }
      try {
        return { ...(await (reads ??= hostedSource(hosted, now, midnight))(after)), ...(own.signs ? { signs: own.signs } : {}) };
      } catch (error) {
        if (!(error instanceof HostedError) || hosted.connected) throw error;
        // It ended. From here on it is as before it was connected, and the screen says why.
        [said, reads] = [{ words: error.message, wrong: true }, null];
        return own;
      }
    },
    remote: {
      host: new URL(hosted.origin).host,
      connected: () => hosted.connected,
      said: () => said,
      connect: async (stop) => {
        said = null;
        try {
          await hosted.connect(undefined, stop);
        } catch (error) {
          said = { words: error instanceof HostedError ? error.message : "It could not be connected. Press c to try again.", wrong: !stop.aborted };
        }
      },
      forget: () => {
        hosted.forget();
        said = { words: "Taken off this computer. Your Allow still stands, and any other computer of yours still reads: end it in Settings, Integrations, at your Lines. Press c to connect again.", wrong: false };
      },
    },
  };
}
