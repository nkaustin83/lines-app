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

/** One call, at most `ms` of it, its body too. The clock is kept here, since what sends may not pass a signal on. */
async function ask<T>(reader: GitHubReader, path: string, how: { readonly method?: "POST"; readonly body?: string }, ms?: number): Promise<T> {
  if (ms === undefined) return answered<T>(reader, path, how);
  const stop = new AbortController();
  let clock: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, no) => {
    clock = setTimeout(() => (no(new NotNow("GitHub did not answer in time.")), stop.abort()), Math.max(0, ms));
  });
  try {
    return await Promise.race([answered<T>(reader, path, { ...how, signal: stop.signal }), late]);
  } finally {
    clearTimeout(clock);
  }
}

async function answered<T>(reader: GitHubReader, path: string, how: { readonly method?: "POST"; readonly body?: string; readonly signal?: AbortSignal }): Promise<T> {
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
  if (response.status === 403 || response.status === 429) throw new IssuesError("GitHub said it has been asked too much for now, or this sign-in may not read it.");
  if (!response.ok) throw new NotNow(`GitHub could not do that just now (${response.status}).`);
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

/** A repo's closed issues and their labels, newest first, at most `most`. */
export async function closedIssues(repo: string, reader: GitHubReader = {}, most = 1000): Promise<CaseFile> {
  if (!REPO.test(repo) || repo.includes("..")) throw new IssuesError(`${repo} is not a repo. Say it as owner/name.`);
  const { private: hidden } = await get<{ private: boolean }>(reader, `/repos/${repo}`);
  const cases: CaseFile["cases"] = [];
  for (let page = 1; cases.length < most; page++) {
    const issues = await get<Issue[]>(reader, `/repos/${repo}/issues?state=closed&per_page=100&page=${page}`);
    for (const i of issues) {
      // GitHub lists a pull request as an issue.
      if (i.pull_request !== undefined || cases.length >= most) continue;
      cases.push({ id: `${repo}#${i.number}`, title: i.title, body: i.body ?? "", labels: i.labels.map((l) => (typeof l === "string" ? l : l.name)) });
    }
    if (issues.length < 100) break;
  }
  return { kind: "lines-cases", from: hidden === false ? "public" : "private", about: `The closed issues of ${repo}.`, cases };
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
