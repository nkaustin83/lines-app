// Ways in: the ways a signed-in person may come in by, and the presses that add one or take it off. Nate's order of Dec 19, Phase K, his
// pick of 5:27 p.m.: "A. One account, more ways in". Any way they added opens the same account. It is never joined by a matching address:
// adding is always a press by the signed-in person, on this Lines' own page, proved at GitHub, at Google, or by a code.
//
// An added way is one more row of lines_account, and the person's own row is not touched, so who they are stays: their address, their name
// and how they are written. An added address is a row named "email". A code for it is asked of Better Auth under the address the account is
// kept by, in sign-in.ts, where nobody may type that one.
import { bodyOf, type Route } from "./hosted.ts";
import { answered } from "./heard.ts";
import type { PeoplePool } from "./people.ts";
import { type Person, personOf, type WayName } from "./person.ts";
import { addedCodeEmail, addressGiven, addressOf, AT, atHome, authOf, BETTER_AUTH, cameBy, CODE_WORDS, codeCounted, fromAnother, fromHere, HOME, type Outside, roleOf, ROUTES, say, sendByResend, signerOf, TAKEN, toBetterAuth, WAITS, waysOn, withCookies } from "./sign-in.ts";
import { asking, type Step, stepOf, thrown, trouble } from "./trouble.ts";

export const WAYS = `${AT}/ways`;

/** Each way's own name, as the page says it. */
export const NAME = { github: "GitHub", google: "Google", email: "Email" } as const;
const AUTHORIZE = { github: "https://github.com/login/oauth/authorize?", google: "https://accounts.google.com/o/oauth2/v2/auth?" } as const;

export const WAY_WORDS = {
  notHere: "That did not come from this page.",
  signIn: "Sign in first.",
  off: "That way is not on for this Lines. Nothing was added.",
  has: (way: WayName) => `${NAME[way]} is a way in here already. Nothing changed.`,
  hasAddress: "Your account has its email address already. Nothing changed.",
  tooMany: "You have asked for 3 codes in 10 minutes. Wait a while, and ask for one again.",
  // After a press that failed. A code is sent only once the database has said that it is kept.
  askAgain: "Try again in a minute.",
  codeAgain: "Ask for a code again in a minute.",
  addressMaybe: "Your address may be added. Look again. If it is not there, ask for a new code.",
  again: "That did not finish. Nothing was added. Try again.",
  stays: (way: WayName) => `You came in by ${way === "email" ? "a code to this address" : NAME[way]}, so it stays.`,
  none: (way: WayName) => `${NAME[way]} is not added. Nothing changed.`,
  maybe: (way: WayName) => `${NAME[way]} may still be added. Look again before you press again.`,
} as const;

/** One of a person's ways, as a page is told it. `came` is the one they first came in by: it stays. `also` is a code to the address Google gave. */
export type WayIn = { readonly way: WayName; readonly as: string | null; readonly at: string | null; readonly came: boolean; readonly also?: true };

/** How this person may come in. The first is the way they came. A way that was added has a row of its own, and Google's has an address only then. */
export function waysIn(p: Person): WayIn[] {
  const at = p["createdAt"] instanceof Date ? p["createdAt"].toISOString() : typeof p["createdAt"] === "string" ? p["createdAt"] : null;
  const by = cameBy(p);
  const came: WayIn[] = [{ ...by, at, came: true }, ...(by.way === "google" ? [{ way: "email" as const, as: by.as, at, came: false, also: true as const }] : [])];
  const added = p.ways.filter((w) => !came.some((c) => c.way === w.way)).map((w): WayIn => ({ way: w.way, as: w.way === "github" ? (typeof p["login"] === "string" ? p["login"] : null) : w.address, at: w.at, came: false }));
  return [...came, ...added];
}

/** Better Auth's own store, for a code that is for this alone. */
type Codes = {
  readonly api: {
    createVerificationOTP(a: { body: { email: string; type: "change-email" } }): Promise<string>;
    checkVerificationOTP(a: { body: { email: string; type: "change-email"; otp: string } }): Promise<unknown>;
  };
  readonly $context: Promise<{ internalAdapter: { deleteVerificationByIdentifier(identifier: string): Promise<unknown> }; runInBackgroundOrAwait(work: Promise<unknown>): unknown }>;
};

export function wayRoutes(pool: () => PeoplePool, outside: Outside): Route[] {
  const db: PeoplePool = { query: (sql, values) => asking("the database", () => pool().query(sql, values)) };

  /** The signed-in person, and the session that asks, or why not. One who waits is let in to nothing, this too. */
  const whoAsks = async (request: Request): Promise<{ person: Person; session: string } | Response> => {
    const address = addressOf(outside.env);
    const auth = authOf(outside);
    if (!auth || !address || !atHome(request, address)) return say(401, { why: WAY_WORDS.signIn });
    const got = await asking("the database", () => auth.api.getSession({ headers: request.headers }));
    const person = got ? await personOf(db, String(got.user["id"])) : null;
    if (!got || !person || !signerOf(person)) return say(401, { why: WAY_WORDS.signIn });
    if (roleOf(outside, person) === "waiting") return say(403, { why: WAITS });
    return { person, session: got.session.id };
  };

  const look = async (request: Request): Promise<Response> => {
    try {
      const who = await whoAsks(request);
      return who instanceof Response ? who : say(200, { ways: waysIn(who.person), on: waysOn(outside) });
    } catch {
      return say(503, { why: CODE_WORDS.noDatabase });
    }
  };

  /** Sends the browser to GitHub, or to Google, and back. Better Auth's state ties the way back to this session. */
  const add = async (request: Request, person: Person, way: "github" | "google"): Promise<Response> => {
    if (!waysOn(outside)[way]) return say(404, { why: WAY_WORDS.off });
    if (waysIn(person).some((w) => w.way === way)) return say(409, { why: WAY_WORDS.has(way) });
    const [auth, address] = [authOf(outside), addressOf(outside.env)];
    const asked = toBetterAuth(request, address!, `${BETTER_AUTH}/link-social`, { provider: way, callbackURL: `${HOME}?added=${way}`, errorCallbackURL: `${ROUTES.refused}?added` });
    const got = await asking("the database", () => answered(() => auth!.handler(asked)));
    if (got.status === 429) return say(429, { why: "That is too many tries. Wait a minute, and try again." });
    const { url } = (await got.json()) as { url?: unknown };
    if (!got.ok || typeof url !== "string" || !url.startsWith(AUTHORIZE[way])) return say(502, { why: WAY_WORDS.again });
    return withCookies(say(200, { to: url }), got);
  };

  /** Where a code for an added address waits: for the account that asked and the address it was sent to, both, and for nothing else. */
  const under = (person: Person, email: string) => `${String(person["id"])}.${email}`.toLowerCase();
  const mayAddAddress = (person: Person): Response | null => (!waysOn(outside).email ? say(404, { why: WAY_WORDS.off }) : waysIn(person).some((w) => w.way === "email") ? say(409, { why: WAY_WORDS.hasAddress }) : null);

  /** Sends a code. The answer is the same for an address that is free, one that is taken, and one of their own: nobody learns who has an account. */
  const code = async (person: Person, given: unknown): Promise<Response> => {
    const no = mayAddAddress(person);
    if (no) return no;
    const email = addressGiven(given);
    if (!email) return say(400, { why: CODE_WORDS.notAnAddress });
    const secret = outside.env["BETTER_AUTH_SECRET"] ?? "";
    // The address's own count is the one a sign-in code uses. Beside it, one for who asks, where a sign-in has one for the network.
    if (!(await codeCounted(() => db, secret, String(person["id"]), { what: "lines added address" }))) return say(429, { why: WAY_WORDS.tooMany });
    if (!(await codeCounted(() => db, secret, email))) return say(429, { why: CODE_WORDS.addressFull });
    const auth = authOf(outside) as unknown as Codes;
    const otp = await asking("the database", () => auth.api.createVerificationOTP({ body: { email: under(person, email), type: "change-email" } }));
    try {
      await (await auth.$context).runInBackgroundOrAwait(sendByResend(outside.env, email, addedCodeEmail(otp)));
    } catch {
      return say(502, { why: CODE_WORDS.notSent });
    }
    return say(200, { sent: true });
  };

  const enter = async (person: Person, given: unknown, typed: unknown, step: Step): Promise<Response> => {
    const no = mayAddAddress(person);
    if (no) return no;
    const email = addressGiven(given);
    const otp = typeof typed === "string" ? typed.replace(/\s+/g, "") : "";
    if (!email) return say(400, { why: CODE_WORDS.notAnAddress });
    if (!/^\d{6}$/.test(otp)) return say(400, { why: CODE_WORDS.wrong });
    const auth = authOf(outside) as unknown as Codes;
    try {
      await asking("the database", () => auth.api.checkVerificationOTP({ body: { email: under(person, email), type: "change-email", otp } }));
    } catch (e) {
      const why = (thrown(e) as { body?: { code?: unknown } } | null)?.body?.code;
      if (why === "TOO_MANY_ATTEMPTS") return say(400, { why: CODE_WORDS.spent, spent: true });
      if (why === "OTP_EXPIRED") return say(400, { why: CODE_WORDS.expired, spent: true });
      if (why === "INVALID_OTP") return say(400, { why: CODE_WORDS.wrong });
      // Better Auth says this of a right code alone, once it looks for an account under that name. There is none: it is ours. That it
      // checks the code first is what this stands on, and a test holds it by name, for the day Better Auth is brought up to date.
      if (why !== "USER_NOT_FOUND") throw e;
    }
    // The code was right, so it is used up, whatever comes next.
    step.next = WAY_WORDS.addressMaybe;
    await asking("the database", async () => (await auth.$context).internalAdapter.deleteVerificationByIdentifier(`change-email-otp-${under(person, email)}`));
    // Only now is it said that an address is another account's: whoever reads this has proved that the address is theirs.
    const took = await db.query(
      `insert into "lines_account" ("id", "accountId", "providerId", "userId", "createdAt", "updatedAt")
       select $1, $2, 'email', $3, now(), now() where not exists (select 1 from "lines_user" where "email" = $2)
       on conflict do nothing returning "id"`,
      [crypto.randomUUID(), email, person["id"]],
    );
    if (took.rows.length) return say(200, { added: true });
    // One address for each account, and the database holds it: of two presses at the same moment, the second hears that theirs has one.
    const now = await personOf(db, String(person["id"]));
    if (now && waysIn(now).some((w) => w.way === "email")) return say(409, { why: WAY_WORDS.hasAddress });
    return say(409, { why: TAKEN.said(TAKEN.email, roleOf(outside, person) === "owner") });
  };

  /** Takes a way off. Every other session of theirs ends with it, since a session does not say which way began it. Keys and applications stay. */
  const remove = async (person: Person, session: string, way: WayName, step: Step): Promise<Response> => {
    const one = waysIn(person).find((w) => w.way === way);
    if (!one) return say(409, { why: WAY_WORDS.none(way) });
    if (one.came || one.also) return say(409, { why: WAY_WORDS.stays(one.also ? "google" : way) });
    step.next = WAY_WORDS.maybe(way);
    // One statement, so all of it is done or none. GitHub's login and number go from their row with it, and its token with its own.
    await db.query(
      `with gone as (delete from "lines_account" where "userId" = $1 and "providerId" = $2 returning 1),
            out as (delete from "lines_session" where "userId" = $1 and "id" <> $3 and exists (select 1 from gone) returning 1)
       update "lines_user" set "login" = case when $2 = 'github' then null else "login" end, "githubId" = case when $2 = 'github' then null else "githubId" end, "updatedAt" = now()
       where "id" = $1 and exists (select 1 from gone)`,
      [person["id"], way, session],
    );
    return say(200, { removed: true });
  };

  const press = async (request: Request): Promise<Response> => {
    if (fromAnother(request) || !fromHere(request, outside.env)) return say(403, { why: WAY_WORDS.notHere });
    const step = stepOf(request, WAY_WORDS.askAgain);
    try {
      const who = await whoAsks(request);
      if (who instanceof Response) return who;
      const b = (await bodyOf(request)) ?? {};
      step.doing = ["add", "code", "enter", "remove"].find((d) => d === b["do"]) ?? "press";
      if (b["do"] === "code") step.next = WAY_WORDS.codeAgain;
      const way = b["way"];
      if (b["do"] === "add" && (way === "github" || way === "google")) return await add(request, who.person, way);
      if (b["do"] === "code") return await code(who.person, b["email"]);
      if (b["do"] === "enter") return await enter(who.person, b["email"], b["code"], step);
      if (b["do"] === "remove" && (way === "github" || way === "google" || way === "email")) return await remove(who.person, who.session, way, step);
      return say(400, { why: "That is not a press Lines knows. Nothing changed." });
    } catch (e) {
      return trouble(e, step);
    }
  };

  return [
    { method: "GET", path: WAYS, handler: look },
    { method: "POST", path: WAYS, handler: press },
  ];
}

