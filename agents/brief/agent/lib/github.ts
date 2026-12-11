// What the Brief does on GitHub, all of it through the one door. A stand-in GitHub is what the proofs use.
import type { Ticket } from "@eve-lines/lane";

import { briefRepo, callGitHub, issueAt, OutsideRefusedError } from "./outside";

export interface Issue {
  /** owner/repo#12 */
  readonly subject: string;
  readonly title: string;
  readonly body: string;
  readonly labels: readonly string[];
}

/** Where the Brief's issues come from. */
export interface Issues {
  readonly repo: string;
  /** Every open issue, oldest first. */
  open(): Promise<Issue[]>;
  /** Each subject's title. One it cannot read is left out. */
  titles(subjects: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

/** The status and what was being done: none of GitHub's own words, which could quote an issue. */
export class GitHubError extends Error {
  override readonly name = "GitHubError";
}

async function ok(response: Response, did: string): Promise<Response> {
  if (!response.ok) throw new GitHubError(`GitHub answered ${response.status} to ${did}.`);
  return response;
}

type GitHubIssue = { number: number; title: string; body: string | null; labels: ({ name?: string } | string)[]; pull_request?: unknown };

/** The issues in the Brief's own repo. */
export function repoIssues(): Issues {
  const repo = briefRepo();
  if (repo === null) throw new OutsideRefusedError("LINES_REPO is not set to a repo, as owner/name, so there are no issues to read.");
  return {
    repo,

    async open() {
      const found: Issue[] = [];
      for (let page = 1; ; page += 1) {
        const response = await ok(await callGitHub("GET", `/repos/${repo}/issues?state=open&sort=created&direction=asc&per_page=100&page=${page}`), "reading the issues");
        const batch = (await response.json()) as GitHubIssue[];
        for (const issue of batch) {
          // GitHub lists pull requests as issues.
          if (issue.pull_request !== undefined) continue;
          found.push({
            subject: `${repo}#${issue.number}`,
            title: issue.title,
            body: issue.body ?? "",
            labels: issue.labels.map((label) => (typeof label === "string" ? label : (label.name ?? ""))),
          });
        }
        if (batch.length < 100) return found;
      }
    },

    async titles(subjects) {
      const titles = new Map<string, string>();
      await Promise.all(
        [...new Set(subjects)].map(async (subject) => {
          try {
            const at = issueAt(subject);
            const response = await callGitHub("GET", `/repos/${at.repo}/issues/${at.number}`);
            if (response.ok) titles.set(subject, ((await response.json()) as GitHubIssue).title);
          } catch {
            // A card with no title still names its issue.
          }
        }),
      );
      return titles;
    },
  };
}

export async function addLabel(ticket: Ticket): Promise<void> {
  const { repo, number } = issueAt(ticket.subject);
  await ok(await callGitHub("POST", `/repos/${repo}/issues/${number}/labels`, { labels: [ticket.pick] }), "adding a label");
}

export async function takeLabel(ticket: Ticket): Promise<void> {
  const { repo, number } = issueAt(ticket.subject);
  const response = await callGitHub("DELETE", `/repos/${repo}/issues/${number}/labels/${ticket.pick}`);
  // Already gone is what Undo wanted.
  if (response.status !== 404) await ok(response, "taking a label back");
}
