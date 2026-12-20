// A repo's closed issues, as cases. It only ever reads: no comment, no label, nothing sent but the question.
import type { Case, CaseFile } from "./cases.ts";

export interface GitHubReader {
  /** Needed for a private repo, and to read more than a little of a public one. Sent to GitHub alone. */
  readonly token?: string | undefined;
  /** For a test: a stand-in GitHub's address, and how it is reached. */
  readonly api?: string;
  readonly send?: typeof fetch;
}

export class IssuesError extends Error {
  override readonly name = "IssuesError";
}

const get = <T>(reader: GitHubReader, path: string): Promise<T> => ask<T>(reader, path, {});

/** What GitHub did not answer in time, or could not just then: worth one more try, where a refusal is not. */
class NotNow extends IssuesError {}

/** Someone with no sign-in has asked GitHub as much as it allows from one address. Its searches and its other reads are counted apart. */
class Spent extends IssuesError {
  readonly minutes: number;
  constructor(minutes: number) {
    super(`GitHub lets someone who is not signed in to it read only so much at a time, and that is spent. Try again in about ${minutes === 1 ? "a minute" : `${minutes} minutes`}, or sign in with GitHub.`);
    this.minutes = minutes;
  }
}
/** When GitHub says it opens again, in whole minutes from now: by its own wait, or by the time its count starts over. */
function minutesLeft(headers: Headers): number {
  const wait = Number(headers.get("retry-after") ?? NaN);
  const until = Number(headers.get("x-ratelimit-reset") ?? NaN) - Date.now() / 1000;
  const seconds = Number.isFinite(wait) ? wait : until;
  return Number.isFinite(seconds) ? Math.min(60, Math.max(1, Math.ceil(seconds / 60))) : 60;
}

/** One call, at most `ms` of it, its body too. The clock is kept here, since what sends may not pass a signal on. */
async function ask<T>(reader: GitHubReader, path: string, how: { readonly method?: "POST"; readonly body?: string }, ms?: number, heard?: (headers: Headers) => void): Promise<T> {
  if (ms === undefined) return answered<T>(reader, path, how, heard);
  const stop = new AbortController();
  let clock: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, no) => {
    clock = setTimeout(() => (no(new NotNow("GitHub did not answer in time.")), stop.abort()), Math.max(0, ms));
  });
  try {
    return await Promise.race([answered<T>(reader, path, { ...how, signal: stop.signal }, heard), late]);
  } finally {
    clearTimeout(clock);
  }
}

async function answered<T>(reader: GitHubReader, path: string, how: { readonly method?: "POST"; readonly body?: string; readonly signal?: AbortSignal }, heard?: (headers: Headers) => void): Promise<T> {
  let response: Response;
  try {
    response = await (reader.send ?? fetch)(`${reader.api ?? "https://api.github.com"}${path}`, {
      redirect: "error",
      ...how,
      headers: { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", ...(reader.token ? { authorization: `Bearer ${reader.token}` } : {}) },
    });
  } catch {
    throw new NotNow("GitHub could not be reached.");
  }
  if (response.status === 404) throw new IssuesError("GitHub has no such repo or issue, or this sign-in may not see it.");
  if (response.status === 401) throw new IssuesError("GitHub did not take the sign-in.");
  const spent = response.status === 429 || (response.status === 403 && (response.headers.get("x-ratelimit-remaining") === "0" || response.headers.has("retry-after")));
  if (spent && !reader.token) throw new Spent(minutesLeft(response.headers));
  if (response.status === 403 || response.status === 429) throw new IssuesError("GitHub said it has been asked too much for now, or this sign-in may not read it.");
  if (!response.ok) throw new NotNow(`GitHub could not do that just now (${response.status}).`);
  heard?.(response.headers);
  try {
    return (await response.json()) as T;
  } catch {
    throw new NotNow("GitHub's answer could not be read.");
  }
}

const REPO = /^[\w.-]+\/[\w.-]+$/;
interface Issue {
  readonly number: number;
  readonly title: string;
  readonly body: string | null;
  readonly labels: readonly (string | { readonly name: string })[];
  readonly pull_request?: unknown;
}

/**
 * How much of a repo's closed issues was read: how many, the newest; how many there are, where GitHub said; and whether some were, or may
 * have been, left unread. A race on less than there is says so: Nate's order of Dec 19, Phase K, item 24.
 */
export interface HowMuchRead {
  readonly issues: number;
  readonly of: number | null;
  readonly more: boolean;
  /** There only where GitHub's searches for the minute ran out, so that fewer were read: in about how many minutes more may be had. */
  readonly again?: number;
}

/** That, as a person is told it, on the web and at the command line. */
export function readWords({ issues, of, more, again }: HowMuchRead): string {
  const n = (x: number) => x.toLocaleString("en-US");
  if (issues === 0 && !more) return "It has no closed issue.";
  if (!more) return issues === 1 ? "Read its one closed issue." : `Read all ${n(issues)} closed issues.`;
  const read = of === null ? `Read the newest ${n(issues)} closed issues. There may be more.` : `Read the newest ${n(issues)} of ${n(of)} closed issues.`;
  // So a person can choose: race on these, or wait.
  return again === undefined ? read : `${read} GitHub lets someone who is not signed in to it search only so much in a minute. In about ${again === 1 ? "a minute" : `${again} minutes`} it may read more.`;
}

/** A repo's closed issues as cases, and how much of them was read. `read` is no part of a cases file: take it off before one is kept. */
export type ClosedIssues = CaseFile & { readonly read: HowMuchRead };

type Found = { readonly from: CaseFile["from"]; readonly cases: CaseFile["cases"]; readonly read: HowMuchRead };
const caseOf = (repo: string, i: Issue): CaseFile["cases"][number] => ({ id: `${repo}#${i.number}`, title: i.title, body: i.body ?? "", labels: i.labels.map((l) => (typeof l === "string" ? l : l.name)) });

/** A repo's closed issues and their labels, newest first by the day each was made, at most `most`. */
export async function closedIssues(repo: string, reader: GitHubReader = {}, most = 1000): Promise<ClosedIssues> {
  if (!REPO.test(repo) || repo.includes("..")) throw new IssuesError(`${repo} is not a repo. Say it as owner/name.`);
  const { from, cases, read } = await (reader.token ? bySignIn(repo, reader, most) : unsigned(repo, reader, most));
  return { kind: "lines-cases", from, about: `The closed issues of ${repo}.`, cases, read };
}

/** Takes rows of the list as they come, pull requests left out, until there are `most`. True once one more issue than that was seen. */
function taking(repo: string, most: number, cases: CaseFile["cases"]): (rows: readonly Issue[]) => boolean {
  const seen = new Set<number>();
  return (rows) => {
    for (const i of rows) {
      // GitHub lists a pull request as an issue. A list that moved while it was read gives one twice.
      if (i.pull_request !== undefined || seen.has(i.number)) continue;
      if (cases.length >= most) return true;
      seen.add(i.number);
      cases.push(caseOf(repo, i));
    }
    return false;
  };
}

/** With a sign-in: the list, by its pages, as long as it goes. When there are enough, one page more is read at most, to see if there are others. */
async function bySignIn(repo: string, reader: GitHubReader, most: number): Promise<Found> {
  const { private: hidden } = await get<{ private: boolean }>(reader, `/repos/${repo}`);
  const cases: CaseFile["cases"] = [];
  const take = taking(repo, most, cases);
  let more = false;
  for (let page = 1; ; page++) {
    const enough = cases.length >= most;
    const rows = await get<Issue[]>(reader, `/repos/${repo}/issues?state=closed&per_page=100&page=${page}`);
    more = take(rows) || (enough && rows.length === AT_ONCE);
    if (more || rows.length < AT_ONCE) break;
  }
  return { from: hidden === false ? "public" : "private", cases, read: { issues: cases.length, of: more ? null : cases.length, more } };
}

/**
 * With no sign-in, for a repo that is not the person's own: GitHub's search first, and its list where search refuses, by the
 * orchestrator's call of Dec 19. The list names pull requests too, so on a busy repo twenty pages of it hold a few hundred issues, where
 * ten pages of search hold a thousand. Both give the newest first by the day made: the same issues in the same order, tried on 300.
 * One that breaks off for any other reason is refused whole. But ten pages are all the searches GitHub allows from one address in a
 * minute, and an address may be shared: where they are spent on the way, what was read is the newest there is, up to a number that is
 * said, so it is kept, or the list's if that holds more.
 */
async function unsigned(repo: string, reader: GitHubReader, most: number): Promise<Found> {
  let refused: IssuesError;
  let some: Found | null = null;
  try {
    const { found, short } = await bySearch(repo, reader, most);
    if (!short) return found;
    some = waited(found, short);
    if (found.cases.length * 2 >= Math.min(most, SEARCHED.most)) return some;
    refused = short;
  } catch (error) {
    if (!(error instanceof IssuesError)) throw error;
    refused = error;
  }
  try {
    const list = waited(await byCursor(repo, reader, most), refused);
    return some !== null && some.cases.length > list.cases.length ? some : list;
  } catch (error) {
    if (some !== null && error instanceof IssuesError) return some;
    // Both are spent: the one that opens sooner is the one to wait for.
    if (error instanceof Spent && refused instanceof Spent) throw new Spent(Math.min(error.minutes, refused.minutes));
    throw error;
  }
}

/** What was read, with when more may be had, where there is more and the minute's searches are why it was not. */
const waited = (found: Found, why: IssuesError): Found => (found.read.more && why instanceof Spent ? { ...found, read: { ...found.read, again: why.minutes } } : found);

/** GitHub's search stops at this many, and at this many pages. */
const SEARCHED = { most: 1000, pages: 10 };

/**
 * The newest closed issues by GitHub's search, which names this one repo and nothing else: REPO lets no space and no colon into it.
 * Someone with no sign-in finds public repos alone, so what it gives is public. An answer GitHub says it gave up on early is no answer.
 * `short` is why it stopped before it had enough, when what GitHub allows was spent after at least one page.
 */
async function bySearch(repo: string, reader: GitHubReader, most: number): Promise<{ readonly found: Found; readonly short: Spent | null }> {
  const end = Date.now() + LIMITS.questions;
  const q = encodeURIComponent(`repo:${repo} is:issue is:closed`);
  const cases: CaseFile["cases"] = [];
  const want = Math.min(most, SEARCHED.most);
  const take = taking(repo, want, cases);
  const here = `/repos/${repo}`.toLowerCase();
  let of = 0;
  let short: Spent | null = null;
  for (let page = 1; page <= SEARCHED.pages && cases.length < want; page++) {
    type Row = Issue & { readonly state?: string; readonly repository_url?: string };
    let answer: { total_count?: number; incomplete_results?: boolean; items?: readonly Row[] };
    try {
      answer = await ask(reader, `/search/issues?q=${q}&sort=created&order=desc&per_page=100&page=${page}`, {}, Math.min(LIMITS.page, end - Date.now()));
    } catch (error) {
      if (!(error instanceof Spent) || cases.length === 0) throw error;
      short = error;
      break;
    }
    const { total_count: total, items } = answer;
    const whole = answer.incomplete_results === false && Number.isInteger(total) && Array.isArray(items) && items.every((i) => i.state === "closed" && i.repository_url?.toLowerCase().endsWith(here) === true);
    if (!whole) throw new NotNow("GitHub's answer could not be read.");
    of = total as number;
    take(items as readonly Row[]);
    if ((items as readonly Row[]).length < AT_ONCE) break;
  }
  return { found: { from: "public", cases, read: { issues: cases.length, of: Math.max(of, cases.length), more: of > cases.length } }, short };
}

/** Pages of the list read with no sign-in: Nate's order, Phase K, item 24. GitHub takes a page by its number up to the tenth, and by its cursor past it. */
const PAGES = 20;

async function byCursor(repo: string, reader: GitHubReader, most: number): Promise<Found> {
  const end = Date.now() + LIMITS.list;
  const read = <T>(path: string, heard?: (headers: Headers) => void) => ask<T>(reader, path, {}, Math.min(LIMITS.page, end - Date.now()), heard);
  const { private: hidden } = await read<{ private: boolean }>(`/repos/${repo}`);
  const cases: CaseFile["cases"] = [];
  const take = taking(repo, most, cases);
  let at = "page=1";
  let more = false;
  for (let n = 1; n <= PAGES; n++) {
    let next: string | null = null;
    const rows = await read<Issue[]>(`/repos/${repo}/issues?state=closed&per_page=100&${at}`, (headers) => (next = cursorOf(headers)));
    if (!Array.isArray(rows)) throw new NotNow("GitHub's answer could not be read.");
    // Enough, or as far as it goes, with a full page last: there may be others.
    const stops = cases.length >= most || n === PAGES || (next === null && n >= 10);
    more = take(rows) || (stops && rows.length === AT_ONCE);
    if (more || rows.length < AT_ONCE) break;
    at = next === null ? `page=${n + 1}` : `after=${encodeURIComponent(next)}`;
  }
  return { from: hidden === false ? "public" : "private", cases, read: { issues: cases.length, of: more ? null : cases.length, more } };
}

/** The cursor in GitHub's own next link, or null. The cursor alone is taken, and never the address, so where we ask is always ours. */
function cursorOf(headers: Headers): string | null {
  const next = /<([^>]+)>;\s*rel="next"/.exec(headers.get("link") ?? "")?.[1];
  const after = next === undefined ? null : (URL.parse(next)?.searchParams.get("after") ?? null);
  return after !== null && /^[\w+/=:.-]{1,400}$/.test(after) ? after : null;
}

/** One issue's words, by owner/repo#12. Null when it is gone. */
export async function gitHubIssue(subject: string, reader: GitHubReader = {}): Promise<{ title: string; body: string } | null> {
  const match = /^([\w.-]+\/[\w.-]+)#([1-9]\d*)$/.exec(subject);
  if (match === null || subject.includes("..")) return null;
  try {
    const issue = await get<Issue>(reader, `/repos/${match[1]}/issues/${match[2]}`);
    return wordsOf(issue);
  } catch (error) {
    if (error instanceof IssuesError && /no such/.test(error.message)) return null;
    throw error;
  }
}

/** GitHub answers this many issues in one question, or on one page. 750 are eight questions. */
const AT_ONCE = 100;
/** Pages of the closed list read side by side: enough to be quick, and few enough that GitHub does not call it a flood. */
const SIDE_BY_SIDE = 4;

/**
 * How long each read may take, in milliseconds. A race's cost is stated inside one request of five minutes, so both ways
 * together end well before it: the questions by 45 seconds, and the list by 150 more.
 */
const LIMITS = { question: 15_000, questions: 45_000, page: 20_000, list: 150_000 };

type Words = Case["state"];
const wordsOf = ({ title, body }: { readonly title: string; readonly body: string | null }): Words => ({ title, body: body ?? "" });

/** What the questions found: the words, the numbers GitHub gave no answer for, and whether the repo is private, if it said. */
interface Asked {
  readonly words: Map<number, Words>;
  readonly open: Set<number>;
  readonly hidden: boolean | null;
}

/**
 * Issues by number, a hundred to a question, by GitHub's GraphQL. The first question that fails, or gives no issue at all,
 * ends the asking, and what is left stays open. It never throws for GitHub's sake: why does not matter, since the list is next.
 */
async function byNumber(owner: string, name: string, numbers: readonly number[], reader: GitHubReader, limits: typeof LIMITS): Promise<Asked> {
  const words = new Map<number, Words>();
  const open = new Set(numbers);
  let hidden: boolean | null = null;
  const end = Date.now() + limits.questions;
  type Found = { number: number; title: string; body: string | null } | null;
  type Answer = { data?: { repository?: (Record<string, Found> & { isPrivate: boolean }) | null } | null; errors?: readonly { type?: string; path?: readonly unknown[] }[] };
  for (let from = 0; from < numbers.length; from += AT_ONCE) {
    const some = numbers.slice(from, from + AT_ONCE);
    const query = `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name, followRenames: false) { isPrivate ${some.map((n) => `i${n}: issue(number: ${n}) { number title body }`).join(" ")} } }`;
    let answer: Answer;
    try {
      answer = await ask<Answer>(reader, "/graphql", { method: "POST", body: JSON.stringify({ query, variables: { owner, name } }) }, Math.min(limits.question, end - Date.now()));
    } catch (error) {
      if (error instanceof IssuesError) break;
      throw error;
    }
    const repo = answer.data?.repository;
    if (!repo) break;
    hidden = hidden === true || repo.isPrivate !== false;
    // GitHub answers 200 even when it refuses an issue, and gives null for it as for one that is gone. Only its own "not found",
    // said of that issue, means gone.
    const gone = new Set((answer.errors ?? []).flatMap((e) => (e.type === "NOT_FOUND" && e.path?.[0] === "repository" && typeof e.path[1] === "string" ? [e.path[1]] : [])));
    const got = some.filter((n) => repo[`i${n}`]);
    if (got.length === 0) break;
    for (const n of some) {
      const issue = repo[`i${n}`];
      // One moved elsewhere may answer under the old number with its new one: it is gone from here.
      if (issue && issue.number === n) words.set(n, wordsOf(issue));
      if (issue || gone.has(`i${n}`)) open.delete(n);
    }
  }
  return { words, open, hidden };
}

/**
 * The same issues from the repo's list of closed ones, by the GET every race on closed issues makes: each page of it until every
 * number is found or the list ends, past the newest thousand too. One that is open again is not on it. A page that fails for the
 * moment is asked once more. A list that breaks off is refused whole: half of it would be the newest half.
 */
async function byList(repo: string, wanted: ReadonlySet<number>, reader: GitHubReader, limits: typeof LIMITS): Promise<{ words: Map<number, Words>; hidden: boolean }> {
  const end = Date.now() + limits.list;
  const read = async <T>(path: string): Promise<T> => {
    const once = () => ask<T>(reader, path, {}, Math.min(limits.page, end - Date.now()));
    try {
      return await once();
    } catch (error) {
      if (!(error instanceof NotNow) || Date.now() >= end) throw error;
      return once();
    }
  };
  const { private: hidden } = await read<{ private: boolean }>(`/repos/${repo}`);
  const words = new Map<number, Words>();
  for (let page = 1; words.size < wanted.size; page += SIDE_BY_SIDE) {
    // Pages that come at once never lose to a clock, so the time is read here too.
    if (Date.now() >= end) throw new NotNow("GitHub did not answer in time.");
    const pages = await Promise.all(Array.from({ length: SIDE_BY_SIDE }, (_, i) => read<Issue[]>(`/repos/${repo}/issues?state=closed&per_page=100&page=${page + i}`)));
    if (!pages.every(Array.isArray)) throw new NotNow("GitHub's answer could not be read.");
    // GitHub lists a pull request as an issue.
    for (const i of pages.flat()) if (i.pull_request === undefined && wanted.has(i.number)) words.set(i.number, wordsOf(i));
    if (pages.some((p) => p.length < AT_ONCE)) break;
  }
  return { words, hidden: hidden !== false };
}

/**
 * Many issues' words at once, by owner/repo#12, all of one repo: for a race on the cases another race used. They are asked by
 * number, which takes seconds, and whatever GitHub will not answer that way is looked for in its list of closed issues, which
 * may take a minute. Both only read. One that neither way gives is not in what comes back: it is gone, moved, a pull request, or
 * open again. It needs a token, as GitHub answers no question by number without one.
 */
export async function issuesByNumber(subjects: readonly string[], reader: GitHubReader = {}, limits: Partial<typeof LIMITS> = {}): Promise<{ from: CaseFile["from"]; words: Map<string, Words> }> {
  const read = subjects.map((s) => /^([\w.-]+)\/([\w.-]+)#([1-9]\d{0,9})$/.exec(s));
  const [first] = read;
  if (!first || subjects.some((s) => s.includes(".."))) throw new IssuesError("Those cases are not a repo's issues, so their words cannot be read again.");
  const [, owner, name] = first as unknown as [string, string, string];
  if (read.some((m) => m === null || m[1] !== owner || m[2] !== name)) throw new IssuesError("Those cases are not all of one repo, so their words cannot be read again.");
  if (!reader.token) throw new IssuesError("GitHub reads many issues at once only for someone signed in. Sign in, or set GITHUB_TOKEN.");
  const numbers = [...new Set(read.map((m) => Number((m as RegExpExecArray)[3])))];
  const most = { ...LIMITS, ...limits };
  const asked = await byNumber(owner, name, numbers, reader, most);
  const listed = asked.open.size === 0 ? null : await byList(`${owner}/${name}`, asked.open, reader, most);
  const words = new Map<string, Words>();
  for (const n of numbers) {
    const found = asked.words.get(n) ?? listed?.words.get(n);
    if (found) words.set(`${owner}/${name}#${n}`, found);
  }
  return { from: asked.hidden === true || listed?.hidden === true ? "private" : "public", words };
}
