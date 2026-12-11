// A ruleset in a GitHub repo, for a workbench on the web: a yes is a commit, through GitHub's REST API, to a branch
// passed in, or a pull request when asked. The token is passed in, is sent to GitHub alone, and is in no error.
import type { Files } from "./files.ts";
import { isRulesetFile, Moved, onlyRuleset, RepoError, type Repo } from "./repo.ts";

export interface GitHubPlace {
  readonly token: string;
  readonly owner: string;
  readonly repo: string;
  /** The branch a yes is committed to. */
  readonly branch: string;
  /** Opens a pull request to the branch, in place of a commit on it. */
  readonly pullRequest?: boolean;
  /** For a test: a stand-in GitHub's address, and how it is reached. */
  readonly api?: string;
  readonly send?: typeof fetch;
}

/** GitHub would not move the branch. */
class NotMoved extends Error {}

/** What GitHub's answer means, in plain words. */
function wordsFor(status: number, what: string): string {
  if (status === 401) return "GitHub did not take the sign-in. Sign in again.";
  if (status === 403 || status === 429) return "GitHub said no: this sign-in may not do that here, or it has asked too much for now.";
  if (status === 404) return `GitHub has no such place, or this sign-in may not see it: ${what}.`;
  return `GitHub could not do that just now (${status}): ${what}.`;
}

export function githubRepo(place: GitHubPlace): Repo {
  const { token, branch } = place;
  for (const [name, value] of [["owner", place.owner], ["repo", place.repo]] as const) {
    if (!/^[\w.-]+$/.test(value) || /^\.+$/.test(value)) throw new RepoError(`${value} is not a GitHub ${name}.`);
  }
  // Near enough to git's own rule for a branch's name: no climb, no space, no odd mark.
  if (!/^\w[\w./-]*$/.test(branch) || branch.includes("..") || branch.includes("//")) throw new RepoError(`${branch} is not a branch's name.`);
  const base = `${place.api ?? "https://api.github.com"}/repos/${place.owner}/${place.repo}`;

  async function ask<T>(method: string, path: string, what: string, body?: unknown): Promise<T> {
    let response: Response;
    try {
      response = await (place.send ?? fetch)(`${base}${path}`, {
        method,
        redirect: "error",
        headers: {
          accept: "application/vnd.github+json",
          "x-github-api-version": "2022-11-28",
          authorization: `Bearer ${token}`,
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch {
      throw new RepoError(`GitHub could not be reached: ${what}.`);
    }
    if (!response.ok) {
      // Moving a branch is refused when it has moved on, and when it takes no direct commits. write says which.
      if (method === "PATCH" && (response.status === 422 || response.status === 409)) throw new NotMoved();
      throw new RepoError(wordsFor(response.status, what));
    }
    return (await response.json()) as T;
  }

  const headOf = async () => (await ask<{ object: { sha: string } }>("GET", `/git/ref/heads/${branch}`, `the branch ${branch}`)).object.sha;
  const treeOf = async (commit: string) => (await ask<{ tree: { sha: string } }>("GET", `/git/commits/${commit}`, "the latest commit")).tree.sha;
  async function textOf(path: string, sha: string): Promise<string> {
    const blob = await ask<{ content: string; encoding: string }>("GET", `/git/blobs/${sha}`, path);
    if (blob.encoding !== "base64") throw new RepoError(`GitHub sent ${path} in a way Lines does not read.`);
    return new TextDecoder().decode(Uint8Array.from(atob(blob.content.replace(/\s/g, "")), (c) => c.charCodeAt(0)));
  }

  return {
    async read() {
      const at = await headOf();
      const list = await ask<{ tree: { path: string; type: string; sha: string }[]; truncated: boolean }>("GET", `/git/trees/${await treeOf(at)}?recursive=1`, "the repo's files");
      if (list.truncated) throw new RepoError("The repo holds more files than GitHub lists at once, so Lines cannot read its rules.");
      const queue = list.tree.filter((e) => e.type === "blob" && isRulesetFile(e.path));
      const files: Record<string, string> = {};
      // A few at a time: GitHub turns away a burst.
      const worker = async () => {
        for (let e = queue.shift(); e !== undefined; e = queue.shift()) files[e.path] = await textOf(e.path, e.sha);
      };
      await Promise.all(Array.from({ length: 6 }, worker));
      return { files: files as Files, at };
    },

    async write(result, at) {
      const changes = Object.entries(result.files);
      onlyRuleset(changes.map(([path]) => path));
      if (changes.length === 0) throw new RepoError("There is nothing to write.");
      if ((await headOf()) !== at) throw new Moved();
      const tree = await ask<{ sha: string }>("POST", "/git/trees", "the new files", {
        base_tree: await treeOf(at),
        tree: changes.map(([path, text]) => ({ path, mode: "100644", type: "blob", ...(text === null ? { sha: null } : { content: text }) })),
      });
      const commit = await ask<{ sha: string; html_url?: string }>("POST", "/git/commits", "the commit", { message: result.message, tree: tree.sha, parents: [at] });
      if (!place.pullRequest) {
        // Never by force: a branch that moved on refuses.
        try {
          await ask("PATCH", `/git/refs/heads/${branch}`, `the branch ${branch}`, { sha: commit.sha, force: false });
        } catch (error) {
          if (!(error instanceof NotMoved)) throw error;
          if ((await headOf()) !== at) throw new Moved();
          throw new RepoError(`${branch} takes no commit straight onto it, so nothing was written. Give a yes as a pull request instead.`);
        }
        return { at: commit.sha, ...(commit.html_url ? { url: commit.html_url } : {}) };
      }
      const what = /^rules\/([a-z0-9-]+): ([a-z]+)/.exec(result.message);
      const name = `lines/${what ? `${what[1]}-${what[2]}` : "yes"}-${commit.sha.slice(0, 7)}`;
      await ask("POST", "/git/refs", `the branch ${name}`, { ref: `refs/heads/${name}`, sha: commit.sha });
      const pull = await ask<{ html_url: string }>("POST", "/pulls", "the pull request", { title: result.message.split("\n")[0], head: name, base: branch, body: "A yes given in Lines." });
      return { at, url: pull.html_url };
    },
  };
}
