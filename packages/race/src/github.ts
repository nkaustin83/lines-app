// A repo's closed issues, as cases. It only ever reads: no comment, no label, nothing sent but the question.
import type { CaseFile } from "./cases.ts";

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

async function get<T>(reader: GitHubReader, path: string): Promise<T> {
  let response: Response;
  try {
    response = await (reader.send ?? fetch)(`${reader.api ?? "https://api.github.com"}${path}`, {
      redirect: "error",
      headers: { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", ...(reader.token ? { authorization: `Bearer ${reader.token}` } : {}) },
    });
  } catch {
    throw new IssuesError("GitHub could not be reached.");
  }
  if (response.status === 404) throw new IssuesError("GitHub has no such repo or issue, or this sign-in may not see it.");
  if (response.status === 401) throw new IssuesError("GitHub did not take the sign-in.");
  if (response.status === 403 || response.status === 429) throw new IssuesError("GitHub said it has been asked too much for now, or this sign-in may not read it.");
  if (!response.ok) throw new IssuesError(`GitHub could not do that just now (${response.status}).`);
  return (await response.json()) as T;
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
    return { title: issue.title, body: issue.body ?? "" };
  } catch (error) {
    if (error instanceof IssuesError && /no such/.test(error.message)) return null;
    throw error;
  }
}
