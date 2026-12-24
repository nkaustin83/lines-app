// The hosted workbench's rules: the admin's own repo on GitHub, through this Lines' own server. The page asks, and the server
// checks who is signed in, gives the yes, and commits it: server/hosted.ts. The page holds no key, and no token.
import type { LabelDoor, LabelLook, Race, RaceDoor, RaceLook, RacePlan, Refusal } from "../ruleset/race.ts";
import { splitsOf } from "../ruleset/convert-lap.ts";
import type { Elsewhere } from "../ruleset/elsewhere.ts";
import { when } from "../when.ts";
import { asLabels, askOf, type BarTag, type DeployAt, DID, type Host, type OpenPull, type Place, Refused, type Went } from "../ruleset/place.ts";

/** server/hosted.ts and server/sign-in.ts hold the same two. hosted-place.test.ts holds them together. */
export const AT = { rules: "/eve/v1/lines/rules", race: "/eve/v1/lines/race", missed: "/eve/v1/lines/race/missed", running: "/eve/v1/lines/running", who: "/eve/v1/lines/who", in: "/eve/v1/lines/sign-in", another: "/eve/v1/lines/sign-in?another", create: "/eve/v1/lines/sign-in?create", google: "/eve/v1/lines/sign-in?with=google", createGoogle: "/eve/v1/lines/sign-in?with=google&create", code: "/eve/v1/lines/sign-in/code", enter: "/eve/v1/lines/sign-in/enter", ways: "/eve/v1/lines/ways", drafts: "/eve/v1/lines/drafts", labels: "/eve/v1/lines/labels", kept: "/eve/v1/lines/kept", comments: "/eve/v1/lines/comments", agents: "/eve/v1/lines/agents", out: "/eve/v1/lines/sign-out" };

type Got = { files: Record<string, string>; /** Set where the rules are kept in a repo that is not this Lines' own. */ elsewhere?: Elsewhere; /** Each rule the running build does not hold yet, where the server knows. */ behind?: readonly string[] | null; pulls?: readonly OpenPull[]; at?: string; repo: string; branch: string; via: "commit" | "pr" };
type Saved = { at: string; url: string | null; via: "commit" | "pr" };
type Given = {
  fetch: typeof fetch;
  /** Leaves this page for another of this Lines' own. */
  go(to: string): void;
  /** The commit this page's server was deployed from. */
  running?: string | null;
  /** Races show on a rule's row. */
  races?: boolean;
  /** The rules as the page was built, and when, for a member, whose own GitHub may not open the repo they are in. */
  built?: { files: Record<string, string>; at: string };
  /** Hears each yes saved, by a commit or in a pull request, for the Work pane's runs: shell Part 3. */
  ran?: (yes: { rule: string; said: string; url: string | null; via: "commit" | "pr" }) => void;
  /** More for the bar to say, after who is signed in. */
  more?(): readonly BarTag[];
  /** The most one read of the rules may take, in milliseconds: READ_MS, but in a test. */
  most?: number;
  /** Waits, between two looks for the deploy. */
  wait?(ms: number): Promise<void>;
};

const NO_ANSWER = "This Lines did not answer. Check that you are online, and try again.";
const NOT_SAID = "This Lines could not say who is signed in.";
/** No answer came in the time there is for one. It says nothing of what the answer would have been. */
class Late extends Error {}
/**
 * The most one read of the rules may take, and the most the page waits to hear who is signed in. A server may take the call and never answer, and every place that waits on the rules would wait
 * with it, and so would the next read. A read is about ten calls to GitHub one after another for thirty files, and one more for each six files
 * past that.
 */
const READ_MS = 15_000;
/** What is asked, or a failure once `ms` have passed. The clock is kept here, so an answer that began and never ended is late too. */
async function within<T>(ms: number, of: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const stop = new AbortController();
  let clock: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, no) => {
    clock = setTimeout(() => (no(new Late(`This Lines did not answer within ${ms / 1000} seconds.`)), stop.abort()), ms);
  });
  try {
    return await Promise.race([of(stop.signal), late]);
  } finally {
    clearTimeout(clock);
  }
}
/** How often the deploy is looked for: every 3 seconds for two minutes, since most come in half of one, then every 15, for ten in all. */
const SOON = { every: 3_000, until: 2 * 60_000 };
const LATER = { every: 15_000, until: 10 * 60_000 };

/** The way an account was made, and what it is known by there. */
export type CameBy = { readonly way: "github" | "google" | "email"; readonly as: string | null };
const cameBy = (v: unknown): CameBy | null => {
  const { way, as } = (v && typeof v === "object" ? v : {}) as { way?: unknown; as?: unknown };
  return way === "github" || way === "google" || way === "email" ? { way, as: typeof as === "string" ? as : null } : null;
};
export type Role = "owner" | "admin" | "member" | "waiting";
const ROLES: readonly unknown[] = ["owner", "admin", "member", "waiting"] satisfies Role[];
/** Who is signed in, what they may do, and whether anyone could be. No answer reads as no sign-in here. */
/** Which ways in are on for this Lines: GitHub, Google, and a code by email. */
export type Ways = { github: boolean; google: boolean; email: boolean };
const NO_WAYS: Ways = { github: false, google: false, email: false };
/** A server from before Phase C says nothing of ways: then GitHub is its one way, when it is set up. */
const waysIn = (w: unknown, setUp: boolean): Ways => (w && typeof w === "object" ? { github: (w as Ways).github === true, google: (w as Ways).google === true, email: (w as Ways).email === true } : { ...NO_WAYS, github: setUp });
/** What the one who runs this Lines sets on Vercel, when a setting names this person's GitHub handle and no number is known for it: numberToSet, server/sign-in.ts. */
export type ToSet = { readonly setting: string; readonly entry: string };
const isToSet = (v: unknown): v is ToSet => !!v && typeof v === "object" && typeof (v as ToSet).setting === "string" && typeof (v as ToSet).entry === "string";

/**
 * Who is signed in, what they may do, and whether anyone could be. No answer reads as no sign-in here. `handle` is how they are
 * written where Lines keeps who did something; `name` is what to show: with no GitHub, the handle is their Lines account's. `unsaid` is why
 * nothing is known of them, where the server gave no answer in time, or none that says: they may well be signed in. Whether sign-in is set
 * up is the server's own word alone, and a new Lines with nothing set says so with a good answer: who, server/sign-in.ts.
 */
export async function whoIsIn(get: typeof fetch, most = READ_MS): Promise<{ unsaid?: string; setUp: boolean; ways: Ways; handle: string | null; name?: string; github?: string | null; role?: Role; by?: CameBy; running?: string; cameAs?: string; toSet?: ToSet }> {
  try {
    const [res, b] = await within(most, async (signal) => {
      const res = await get(AT.who, { headers: { accept: "application/json" }, signal });
      return [res, await res.json()] as const;
    }) as [Response, { setUp?: unknown; ways?: unknown; handle?: unknown; name?: unknown; github?: unknown; role?: unknown; by?: unknown; running?: unknown; cameAs?: unknown; toSet?: unknown }];
    if (!res.ok || typeof b.setUp !== "boolean") throw new Error();
    return { setUp: b.setUp, ways: waysIn(b.ways, b.setUp), handle: typeof b.handle === "string" ? b.handle : null, ...(typeof b.name === "string" ? { name: b.name } : {}), ...(cameBy(b.by) ? { by: cameBy(b.by)! } : {}), ...(typeof b.github === "string" || b.github === null ? { github: b.github } : {}), ...(ROLES.includes(b.role) ? { role: b.role as Role } : {}), ...(typeof b.running === "string" ? { running: b.running } : {}), ...(typeof b.cameAs === "string" ? { cameAs: b.cameAs } : {}), ...(isToSet(b.toSet) ? { toSet: b.toSet } : {}) };
  } catch (e) {
    return { unsaid: e instanceof Late ? e.message : NOT_SAID, setUp: false, ways: NO_WAYS, handle: null };
  }
}

/** Signs out, and goes to the page anyone may read. Null when it is done, or why not: never shown as signed out when it was not. */
export const signsOut = (get: typeof fetch, go: (to: string) => void) => async (): Promise<string | null> => {
  const res = await get(AT.out, { method: "POST" }).catch(() => null);
  if (!res?.ok) return "You may still be signed in. Try again.";
  go("/");
  return null;
};
const BY = { github: "GitHub", google: "Google", email: "a code by email" } as const;
/**
 * The way an account was made, as the menu says it under the person's name. It says made, since a session does not keep which way began it, and
 * one who signs in with Google to an account GitHub made would wonder whose it is. The orchestrator's call, Dec 19.
 */
export const madeBy = (by: CameBy | undefined): string => (by ? `Account made with ${BY[by.way]}${by.as ? `: ${by.as}` : ""}` : "Signed in");

export function hostedPlace({ fetch: get, go, running = null, races = false, built, more, ran, most = READ_MS, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }: Given): Host {
  let now: Got | null = null;
  let ended = false;
  let deploy: "waits" | "live" | "slow" | null = null;
  let watched = 0;
  // The build this page knows is running, as last heard, and each commit made here, oldest first, with the one that ran at its press.
  let runs = running;
  const commits: { at: string; before: string | null }[] = [];
  let heard = () => {};

  const ask = async <T>(body?: unknown, path = AT.rules, heads?: (h: Headers) => void, signal?: AbortSignal): Promise<T> => {
    let res: Response;
    let b: Record<string, unknown>;
    try {
      res = await get(path, body === undefined ? { headers: { accept: "application/json" }, ...(signal ? { signal } : {}) } : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      b = (await res.json()) as Record<string, unknown>;
    } catch {
      throw new Error(NO_ANSWER);
    }
    ended = res.status === 401;
    if (!res.ok) {
      const why = typeof b["why"] === "string" ? b["why"] : NO_ANSWER;
      // Only a refusal says that nothing changed. Any other failure may have come after the write.
      throw [400, 401, 403, 409].includes(res.status) ? new Refused(why.replace(/ Nothing changed\.$/, "")) : new Error(why.replace(/\.$/, ""));
    }
    heads?.(res.headers);
    return b as T;
  };
  const read = async (): Promise<Got> => {
    now = await within(most, (signal) => ask<Got>(undefined, AT.rules, undefined, signal));
    // What is on the branch is what is running, so there is nothing left to deploy.
    if (deploy === null && running && now.at === running) deploy = "live";
    return now;
  };

  /** Looks, for ten minutes, for the deploy of one commit. The newest press's is the one that counts. */
  const watch = async (commit: string): Promise<void> => {
    const mine = ++watched;
    commits.push({ at: commit, before: runs });
    deploy = "waits";
    heard();
    for (let waited = 0; waited < LATER.until; ) {
      const { every } = waited < SOON.until ? SOON : LATER;
      await wait(every);
      waited += every;
      if (mine !== watched) return;
      const now = (await whoIsIn(get)).running ?? null;
      if (mine !== watched) return;
      const other = now !== null && now !== runs;
      runs = now ?? runs;
      if (now === commit) deploy = "live";
      // Another build came up, this commit's or not: whoever waits on one may ask what it holds.
      if (other || deploy === "live") heard();
      if (deploy === "live") return;
    }
    deploy = "slow";
    heard();
  };

  /** A later commit made here holds each one before it, so its build running is theirs running. */
  const deployOf = (commit: string): DeployAt => {
    const i = commits.findLastIndex((c) => c.at === commit);
    if (i < 0 || runs === null) return "unknown";
    if (commits.slice(i).some((c) => c.at === runs)) return "live";
    return runs !== commits[i]!.before ? "moved" : deploy === "slow" ? "slow" : "waits";
  };

  const press = async (id: string, what: keyof typeof DID, body: unknown, path = AT.rules, went?: (w: Went) => void): Promise<string> => {
    let splits: Went["splits"];
    const { at, url, via } = await ask<Saved>(body, path, (h) => (splits = splitsOf(h.get("server-timing"))));
    went?.({ at, url: url ?? null, via, splits });
    const link = url ? `: ${url}` : "";
    if (via === "pr") {
      const said = `Your press for ${id} is in a pull request${link}. It counts once that is merged, and not squashed.`;
      ran?.({ rule: id, said, url: url ?? null, via });
      return said;
    }
    // A commit in another repo starts no deploy of this Lines, so there is none to look for.
    if (!now?.elsewhere) void watch(at);
    const said = `${DID[what](id, `${now?.repo ?? "your repo"} on GitHub`)}${url ? ` ${url}` : ""}`;
    ran?.({ rule: id, said, url: url ?? null, via: "commit" });
    return said;
  };

  const place: Place = {
    read: async () => {
      if (built) return { files: built.files, answers: null };
      const got = await read();
      return { files: got.files, answers: null, behind: got.behind, ...(got.elsewhere ? { elsewhere: got.elsewhere } : {}), ...(got.pulls ? { pulls: got.pulls } : {}) };
    },
    convert: (draft, _at, went) => press(draft.rule.id, "convert", { do: "convert", rule: draft.rule, labels: asLabels(draft.labels) }, AT.rules, went),
    press: async (rule, what) => {
      const { kind, rule: id, ...more } = await askOf(rule, what);
      return press(id, what, { do: kind, rule: id, ...more });
    },
    where: (id, to) => press(id, to, { do: "where", rule: id, runs: to }),
    waits: () => now?.via === "pr",
  };

  /** A refusal, or any failure, as words to show. */
  const orWhy = <T>(of: Promise<T>): Promise<T | Refusal> => of.catch((e: unknown) => ({ why: e instanceof Error ? e.message : NO_ANSWER }));
  const race: RaceDoor = {
    look: (rule) => orWhy(ask<RaceLook>(undefined, rule ? `${AT.race}?rule=${encodeURIComponent(rule)}` : AT.race)),
    missed: (id, model) => orWhy(ask<{ issues: readonly string[] }>(undefined, `${AT.missed}?race=${encodeURIComponent(id)}&model=${encodeURIComponent(model)}`)),
    plan: (want) => orWhy(ask<RacePlan>({ do: "plan", ...want }, AT.race)),
    run: (want, how) => orWhy(ask<Race>({ do: "run", ...want, ...how }, AT.race)),
    async sign(of, model, typed, sides) {
      try {
        return { outcome: "done", says: await press(of.rule, "sign", { do: "sign", race: of.id, model, typed, ...(sides?.length ? { sides } : {}) }, AT.race) };
      } catch (e) {
        return { outcome: "refused", why: e instanceof Refused ? `${e.message} Nothing changed.` : `It could not be signed${e instanceof Error ? `: ${e.message}` : ""}. Look in Rules before you press again.` };
      }
    },
  };

  const labels: LabelDoor = {
    look: (rule) => orWhy(ask<LabelLook>(undefined, `${AT.labels}?rule=${encodeURIComponent(rule)}`)),
    label: (rule, subject, option) => orWhy(ask<{ labeled: number }>({ do: "label", rule, case: subject, option }, AT.labels)),
  };

  const DEPLOY: Record<"waits" | "live" | "slow", BarTag> = {
    waits: { about: "Vercel is deploying your last change", words: "Deploying", tone: "caution" },
    live: { about: "Your last change is running", words: "Live", tone: "good" },
    slow: { about: "Your last change is saved, and its deploy has not come yet. Look on Vercel", words: "Not live yet", tone: "caution" },
  };
  return {
    place,
    line(trouble) {
      // Who is signed in, and Sign out, are at the rail's foot: Nate's word of Dec 19, that sign out is the app's and not Rules'.
      const bar: BarTag[] = [...(more?.() ?? [])];
      if (ended) return { says: "Your GitHub sign-in has ended. Sign in again to read and change your rules.", press: "Sign in", bar };
      if (now) bar.push({ about: "A change is saved in", words: now.repo }, { about: "On the branch", words: now.branch });
      if (now?.via === "pr") bar.push({ about: "A change waits for you to merge it", words: "by pull request" });
      else if (deploy) bar.push(DEPLOY[deploy]);
      // A member is told how old the rules they read may be.
      return { says: trouble ?? (built ? `These are the rules as this page was built, ${when(built.at)}.` : ""), press: null, bar };
    },
    async pressed() {
      if (ended) go(AT.in);
    },
    listen: (h) => void (heard = h),
    deploy: deployOf,
    landed(commit) {
      // The rule is in the running build, though another commit's: the bar says Live with the row, and no one looks any more.
      if (deploy !== "waits" || commits.at(-1)?.at !== commit) return;
      watched++;
      deploy = "live";
      heard();
    },
    ...(races ? { race, labels } : {}),
    // A member reads the rules as they were built, so nothing there is behind.
    ...(built ? {} : { behind: async () => (await ask<{ behind?: readonly string[] | null }>(undefined, `${AT.running}?at=${encodeURIComponent(now?.at ?? "")}`)).behind ?? null }),
  };
}

/** A draft a member sent the owner, as the server keeps it. */
export type SentDraft = { id: string; by: string; rule: unknown; labels: unknown; sentAt: string };
/** The owner's drafts sent by others: server/drafts.ts. */
export type Inbox = { list(): readonly SentDraft[]; /** `read` is whether it was just read, and not only changed here or as last read. */ listen(heard: (read: boolean) => void): () => void; /** Whether they could be read. When not, the list is as last read. */ refresh(): Promise<boolean>; take(id: string): Promise<{ took: Took; /** Its words as the server let them go, where it said them. One sent again keeps its id, so they may be newer than the list's. */ words?: { rule: unknown; labels: unknown } }> };
/**
 * What became of a draft on a press that takes it. Taken: by this press, the server says. Gone: before this press, by another. Still: not
 * taken, and there on reading again. Lost: no answer came, and it is not there on reading again, so this press took it, or another did.
 * Unknown: no answer came, and the drafts could not be read again either.
 */
export type Took = "taken" | "gone" | "still" | "lost" | "unknown";
/** Sends a draft of one's own to the owner. Null when it was sent, or why not, in words. */
export type Outbox = (draft: { key: string; rule: unknown; labels: unknown }) => Promise<string | null>;

const NOT_SENT = "This Lines did not answer, so it was not sent. Check that you are online, and try again.";

export function inbox(get: typeof fetch): Inbox {
  let all: readonly SentDraft[] = [];
  const ears = new Set<(read: boolean) => void>();
  const tell = (read: boolean) => {
    for (const e of ears) e(read);
  };
  const refresh = async (): Promise<boolean> => {
    let read = false;
    try {
      const res = await get(AT.drafts, { headers: { accept: "application/json" } });
      const b = (await res.json()) as { drafts?: SentDraft[] };
      if (res.ok && Array.isArray(b.drafts)) [all, read] = [b.drafts, true];
    } catch {
      // As last read.
    }
    tell(read);
    return read;
  };
  return {
    list: () => all,
    listen: (h) => {
      ears.add(h);
      return () => void ears.delete(h);
    },
    refresh,
    async take(id) {
      const res = await get(AT.drafts, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ do: "take", id }) }).catch(() => null);
      const b = (await res?.json().catch(() => null)) as { id?: unknown; taken?: unknown; rule?: unknown; labels?: unknown } | null | undefined;
      // This Lines' own answer names the draft. Any other page's, as a network's own sign-in, is no answer.
      if (res?.ok && b?.id === id) {
        all = all.filter((d) => d.id !== id);
        tell(false);
        if (b.taken === false) return { took: "gone" };
        return { took: "taken", ...(b.rule && b.labels ? { words: { rule: b.rule, labels: b.labels } } : {}) };
      }
      if (!(await refresh())) return { took: "unknown" };
      if (all.some((d) => d.id === id)) return { took: "still" };
      // Refused, so this press took nothing. Any other answer may have come after the server let it go.
      return { took: res && res.status >= 400 && res.status < 500 ? "gone" : "lost" };
    },
  };
}

export const outbox = (get: typeof fetch): Outbox => async ({ key, rule, labels }) => {
  try {
    const res = await get(AT.drafts, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ do: "send", key, rule, labels }) });
    if (res.ok) return null;
    const b = (await res.json().catch(() => ({}))) as { why?: unknown };
    return typeof b.why === "string" ? b.why : NOT_SENT;
  } catch {
    return NOT_SENT;
  }
};
