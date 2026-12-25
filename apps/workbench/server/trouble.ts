// What a route says when something it asked for did not come, and the one line it leaves in the log. GitHub is named only where GitHub was
// asked and did not do it, and the database only where it gave no answer. Anything else is Lines' own, and no one is named for it.
//
// Who was asked is marked where the question is asked, since an error does not say: a line cut to GitHub and one cut to the database carry
// the same code. So what no one marked is never taken for either's. It imports none of the routes, so each of them may read it.
import { gaveNoAnswer } from "./no-answer.ts";

export type Who = "GitHub" | "the database";
class Failed extends Error {
  override readonly name = "Failed";
  readonly who: Who;
  readonly was: unknown;
  constructor(who: Who, was: unknown) {
    super(`${who} was asked, and it did not go well.`);
    this.who = who;
    this.was = was;
  }
}
/** Asks one of the two, so that whatever is thrown is known as from there. */
export async function asking<T>(who: Who, work: () => T | Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (e) {
    throw e instanceof Failed ? e : new Failed(who, e);
  }
}
/** What was thrown, as it was before it was marked. */
export const thrown = (e: unknown): unknown => (e instanceof Failed ? e.was : e);

/**
 * Where a route is, as it goes: what it does now, for the log, and what a person is told to do next if that fails. Where that can change while
 * an answer is waited for, it is a question of its own, asked as the words are said.
 */
export type Step = { readonly route: string; doing: string; next: string | (() => string) };
/** After a read, which changed nothing. */
export const READ_AGAIN = "Read again in a minute.";
/** After a press that may have been done before it failed: a commit whose answer was lost is there. It never says that nothing changed. */
export const LOOK_AGAIN = "Look again before you press again.";
export const stepOf = (request: Request, next: string): Step => ({ route: `${request.method} ${new URL(request.url).pathname}`, doing: "start", next });

export const MOVED = "The rules changed since this page read them, so nothing was saved. Look again, then press again.";
const SILENT = "GitHub did not answer.";
const UNREAD = "Lines asked GitHub, and could not use what came back.";
const NO_DATABASE = "This Lines could not reach its database.";
const OURS = "Lines could not do that.";

const no = (status: number, why: string, more: object = {}): Response => Response.json({ why, ...more }, { status });
const LIKE_A_TOKEN = /gh[a-z]_/i;
/** A name or a code, and never a word more: either may be set to anything. */
const plain = (v: unknown): string | null => (typeof v === "string" && /^[A-Za-z0-9_]{1,40}$/.test(v) && !LIKE_A_TOKEN.test(v) ? v : null);
/** The first code at any depth, since fetch, and what wraps a database, keep it on the cause. */
function codeOf(error: unknown, depth = 0): string | null {
  if (!error || typeof error !== "object" || depth > 5) return null;
  const { code, cause, errors } = error as { code?: unknown; cause?: unknown; errors?: unknown };
  return plain(code) ?? codeOf(cause, depth + 1) ?? (Array.isArray(errors) ? errors.reduce<string | null>((got, e) => got ?? codeOf(e, depth + 1), null) : null);
}

/** Leaves the one line in the log, and gives who was asked and whether they gave no answer. */
export function logged(e: unknown, step: Step): { who: Who | null; silent: boolean } {
  const who = e instanceof Failed ? e.who : null;
  const was = thrown(e);
  const code = codeOf(was);
  console.error(`${step.route} failed at ${step.doing}${who ? `, asking ${who}` : ""}: ${plain((was as { name?: unknown } | null | undefined)?.name) ?? "unnamed"}${code ? ` ${code}` : ""}`);
  return { who, silent: gaveNoAnswer(was) };
}
/**
 * The answer to give. What packages/rules and packages/race say in their own words is fit to show, unless it holds a token, and says what
 * GitHub said. For anything else the log keeps which route it was, what it was doing, who was asked, and the error's name and code. Never
 * its message, which may hold a token, an address, or a question.
 */
export function trouble(e: unknown, step: Step): Response {
  const { name, stale, message } = (thrown(e) ?? {}) as { name?: unknown; stale?: unknown; message?: unknown };
  if (stale === true) return no(409, MOVED, { stale: true });
  if ((name === "RepoError" || name === "IssuesError") && typeof message === "string" && !LIKE_A_TOKEN.test(message)) return no(502, message);
  const { who, silent } = logged(e, step);
  const [status, why] = who === "GitHub" ? [502, silent ? SILENT : UNREAD] : who && silent ? [503, NO_DATABASE] : [500, OURS];
  return no(status, `${why} ${typeof step.next === "string" ? step.next : step.next()}`);
}
