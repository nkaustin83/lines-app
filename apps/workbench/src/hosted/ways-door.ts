// Ways in, as Settings, Integrations reads them and presses them: Nate's order of Dec 19, Phase K. server/ways.ts decides all of it, and alone knows
// why not. Nothing here keeps the address or the code.
import { AT } from "./hosted-place.ts";

export type WayName = "github" | "google" | "email";
/** One way in: what it is known by, since when, whether it is the one they came by, and whether it is a code to the address Google gave. */
export type WayIn = { readonly way: WayName; readonly as: string | null; readonly at: string | null; readonly came: boolean; readonly also?: boolean };
export type MyWays = { readonly ways: readonly WayIn[]; readonly on: Readonly<Record<WayName, boolean>> };
type No = { readonly why: string; readonly spent?: boolean };

export type WaysDoor = {
  read(): Promise<MyWays | No>;
  /** Where to send the browser to add GitHub or Google, or why not. */
  add(way: "github" | "google"): Promise<{ to: string } | No>;
  /** Null when it is done, or why not. */
  code(email: string): Promise<No | null>;
  enter(email: string, code: string): Promise<No | null>;
  remove(way: WayName): Promise<No | null>;
};

const NO_ANSWER = "This Lines did not answer. Look again before you press again.";
const GOES = { github: "https://github.com/login/oauth/authorize?", google: "https://accounts.google.com/o/oauth2/v2/auth?" } as const;
export const WAY = { github: "GitHub", google: "Google", email: "Email" } as const;

export function waysDoor(get: typeof fetch): WaysDoor {
  const ask = async (body?: unknown): Promise<{ ok: boolean; b: Record<string, unknown> } | null> => {
    try {
      const res = await get(AT.ways, body === undefined ? { headers: { accept: "application/json" } } : { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });
      return { ok: res.ok, b: ((await res.json().catch(() => ({}))) ?? {}) as Record<string, unknown> };
    } catch {
      return null;
    }
  };
  const no = (got: Awaited<ReturnType<typeof ask>>): No => ({ why: typeof got?.b["why"] === "string" ? got.b["why"] : NO_ANSWER, ...(got?.b["spent"] === true ? { spent: true } : {}) });
  const done = async (body: unknown, said: string) => {
    const got = await ask(body);
    return got?.ok && got.b[said] === true ? null : no(got);
  };
  return {
    async read() {
      const got = await ask();
      return got?.ok && Array.isArray(got.b["ways"]) && got.b["on"] ? (got.b as unknown as MyWays) : no(got);
    },
    async add(way) {
      const got = await ask({ do: "add", way });
      const to = got?.b["to"];
      // Only ever to that way's own page.
      return got?.ok && typeof to === "string" && to.startsWith(GOES[way]) ? { to } : no(got);
    },
    code: (email) => done({ do: "code", email: email.trim() }, "sent"),
    enter: (email, code) => done({ do: "enter", email: email.trim(), code }, "added"),
    remove: (way) => done({ do: "remove", way }, "removed"),
  };
}

const ORDER: readonly WayName[] = ["github", "google", "email"];
export type WayRow = { readonly way: WayName; readonly is: WayIn | null };
/** Each way that is on here, in one order, with the person's own where they have it. Email is left out of what may be added for one who has an address. */
export const rowsOf = ({ ways, on }: MyWays): WayRow[] =>
  ORDER.filter((way) => on[way]).map((way) => ({ way, is: ways.find((w) => w.way === way) ?? null }));

const day = (at: string | null): string => (at ? new Date(at).toLocaleDateString("en", { month: "short", day: "numeric" }) : "");
/** What is said of a way under its name. */
export function saidOf(way: WayName, is: WayIn | null): string {
  if (!is) return way === "github" ? "Not added. Add it to change rules with your own GitHub account, where this Lines asks for it." : "Not added.";
  if (is.also) return "A code sent to it opens this account too.";
  return is.came ? `You came in this way${is.at ? `, ${day(is.at)}` : ""}. It stays.` : `Added ${day(is.at)}.`;
}
const OTHERS = "Everywhere else you are signed in is signed out. Your keys and applications stay.";
/** What taking a way off does, said before it is done. */
export const removing = (way: WayName): string =>
  way === "email"
    ? `If you remove it, a code sent there no longer opens this account. ${OTHERS}`
    : way === "google"
      ? `If you remove it, Google no longer opens this account. ${OTHERS}`
      : `If you remove it, GitHub no longer opens this account, and your changes to rules go by Lines' own GitHub App. ${OTHERS}`;
export const added = (way: WayName): string => `${way === "email" ? "Your email address" : WAY[way]} is added. From now on it opens this account.`;
export const removed = (way: WayName): string => `${way === "email" ? "Your email address" : WAY[way]} is removed. Everywhere else you were signed in is signed out.`;
