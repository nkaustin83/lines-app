// The hosted workbench's rules: the admin's own repo on GitHub, through this Lines' own server. The page asks, and the server
// checks who is signed in, gives the yes, and commits it: server/hosted.ts. The page holds no key, and no token.
import type { Race, RaceDoor, RaceLook, RacePlan, Refusal } from "../ruleset/race.ts";
import { asLabels, askOf, type BarTag, DID, type Host, type Place, Refused } from "../ruleset/place.ts";

/** server/hosted.ts and server/sign-in.ts hold the same two. hosted-place.test.ts holds them together. */
export const AT = { rules: "/eve/v1/lines/rules", race: "/eve/v1/lines/race", who: "/eve/v1/lines/who", in: "/eve/v1/lines/sign-in", another: "/eve/v1/lines/sign-in?another", create: "/eve/v1/lines/sign-in?create", out: "/eve/v1/lines/sign-out" };

type Got = { files: Record<string, string>; at?: string; repo: string; branch: string; via: "commit" | "pr" };
type Saved = { at: string; url: string | null; via: "commit" | "pr" };
type Given = {
  handle: string;
  fetch: typeof fetch;
  /** Leaves this page for another of this Lines' own. */
  go(to: string): void;
  /** The commit this page's server was deployed from. */
  running?: string | null;
  /** Races show on a rule's row. */
  races?: boolean;
  /** The rules as the page was built, for a member, whose own GitHub may not open the repo they are in. */
  built?: Record<string, string>;
  /** More for the bar to say, after who is signed in. */
  more?(): readonly BarTag[];
  /** Waits, between two looks for the deploy. */
  wait?(ms: number): Promise<void>;
};

const NO_ANSWER = "This Lines did not answer. Check that you are online, and try again.";
const LOOKS = 40;
const EVERY_MS = 15_000;

export type Role = "owner" | "admin" | "member" | "waiting";
const ROLES: readonly unknown[] = ["owner", "admin", "member", "waiting"] satisfies Role[];
/** Who is signed in, what they may do, and whether anyone could be. No answer reads as no sign-in here. */
export async function whoIsIn(get: typeof fetch): Promise<{ setUp: boolean; handle: string | null; role?: Role; running?: string; cameAs?: string }> {
  try {
    const res = await get(AT.who, { headers: { accept: "application/json" } });
    const b = (await res.json()) as { setUp?: unknown; handle?: unknown; role?: unknown; running?: unknown; cameAs?: unknown };
    return res.ok ? { setUp: b.setUp === true, handle: typeof b.handle === "string" ? b.handle : null, ...(ROLES.includes(b.role) ? { role: b.role as Role } : {}), ...(typeof b.running === "string" ? { running: b.running } : {}), ...(typeof b.cameAs === "string" ? { cameAs: b.cameAs } : {}) } : { setUp: false, handle: null };
  } catch {
    return { setUp: false, handle: null };
  }
}

export function hostedPlace({ handle, fetch: get, go, running = null, races = false, built, more, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }: Given): Host {
  let now: Got | null = null;
  let ended = false;
  let deploy: "waits" | "live" | "slow" | null = null;
  let watched = 0;
  let heard = () => {};

  const ask = async <T>(body?: unknown, path = AT.rules): Promise<T> => {
    let res: Response;
    let b: Record<string, unknown>;
    try {
      res = await get(path, body === undefined ? { headers: { accept: "application/json" } } : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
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
    return b as T;
  };
  const read = async (): Promise<Got> => {
    now = await ask<Got>();
    // What is on the branch is what is running, so there is nothing left to deploy.
    if (deploy === null && running && now.at === running) deploy = "live";
    return now;
  };

  /** Looks, for ten minutes, for the deploy of one commit. The newest press's is the one that counts. */
  const watch = async (commit: string): Promise<void> => {
    const mine = ++watched;
    deploy = "waits";
    heard();
    for (let i = 0; i < LOOKS; i++) {
      await wait(EVERY_MS);
      if (mine !== watched) return;
      const { running } = await whoIsIn(get);
      if (mine !== watched) return;
      if (running === commit) {
        deploy = "live";
        heard();
        return;
      }
    }
    deploy = "slow";
    heard();
  };

  const press = async (id: string, what: keyof typeof DID, body: unknown, path = AT.rules): Promise<string> => {
    const { at, url, via } = await ask<Saved>(body, path);
    const link = url ? `: ${url}` : "";
    if (via === "pr") return `Your press for ${id} is in a pull request${link} . It counts once that is merged, and not squashed.`;
    void watch(at);
    return `${DID[what](id, `${now?.repo ?? "your repo"} on GitHub`)}${url ? ` ${url}` : ""}`;
  };

  const place: Place = {
    read: async () => ({ files: built ?? (await read()).files, answers: null }),
    convert: (draft) => press(draft.rule.id, "convert", { do: "convert", rule: draft.rule, labels: asLabels(draft.labels) }),
    press: async (rule, what) => {
      const { kind, rule: id, ...more } = await askOf(rule, what);
      return press(id, what, { do: kind, rule: id, ...more });
    },
    waits: () => now?.via === "pr",
  };

  /** A refusal, or any failure, as words to show. */
  const orWhy = <T>(of: Promise<T>): Promise<T | Refusal> => of.catch((e: unknown) => ({ why: e instanceof Error ? e.message : NO_ANSWER }));
  const race: RaceDoor = {
    look: () => orWhy(ask<RaceLook>(undefined, AT.race)),
    plan: (want) => orWhy(ask<RacePlan>({ do: "plan", ...want }, AT.race)),
    run: (want, how) => orWhy(ask<Race>({ do: "run", ...want, ...how }, AT.race)),
    async sign(of, model, typed) {
      try {
        return { outcome: "done", says: await press(of.rule, "sign", { do: "sign", race: of.id, model, typed }, AT.race) };
      } catch (e) {
        return { outcome: "refused", why: e instanceof Refused ? `${e.message} Nothing changed.` : `It could not be signed${e instanceof Error ? `: ${e.message}` : ""}. Look in Rules before you press again.` };
      }
    },
  };

  const DEPLOY: Record<"waits" | "live" | "slow", BarTag> = {
    waits: { about: "Vercel is deploying your last change", words: "Deploying", tone: "caution" },
    live: { about: "Your last change is running", words: "Live", tone: "good" },
    slow: { about: "Your last change is saved, and its deploy has not come yet. Look on Vercel", words: "Not live yet", tone: "caution" },
  };
  return {
    place,
    line(trouble) {
      const bar: BarTag[] = [{ about: "Signed in as", words: handle }];
      bar.push(...(more?.() ?? []));
      if (ended) return { says: "Your GitHub sign-in has ended. Sign in again to read and change your rules.", press: "Sign in", bar };
      if (now) bar.push({ about: "A change is saved in", words: now.repo }, { about: "On the branch", words: now.branch });
      if (now?.via === "pr") bar.push({ about: "A change waits for you to merge it", words: "by pull request" });
      else if (deploy) bar.push(DEPLOY[deploy]);
      return { says: trouble ?? "", press: "Sign out", bar };
    },
    async pressed() {
      if (ended) return go(AT.in);
      const res = await get(AT.out, { method: "POST" }).catch(() => null);
      // Never shown as signed out when it was not.
      if (!res?.ok) throw new Error("You may still be signed in. Try again.");
      go("/");
    },
    listen: (h) => void (heard = h),
    ...(races ? { race } : {}),
  };
}
