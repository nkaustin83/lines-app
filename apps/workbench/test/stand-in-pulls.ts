// The stand-in GitHub, with its pull requests listed, merged and closed, as GitHub does it. For tests alone: nothing reaches a network.
import type { StandIn } from "../../../packages/rules/test/stand-in-github.ts";

export type WithPulls = {
  /** In place of fetch: the stand-in's own, and the list of open pull requests. */
  send: typeof fetch;
  /** Merges one, by its number. One whose branch began before another was merged clashes, as two yeses of Lines always do. */
  merge(n: number): Promise<void>;
  close(n: number): void;
  /** Others on the list, newest first, before Lines' own. */
  others: object[];
  /** What the list answers in place of 200, when set. */
  refuses: number | null;
};

export function withPulls(gitHub: StandIn, { token, owner, repo }: { token: string; owner: string; repo: string }): WithPulls {
  const done = new Set<number>();
  const root = `https://api.github.com/repos/${owner}/${repo}`;
  const ask = async (method: string, path: string, body?: object) => {
    const r = await gitHub.send(`${root}${path}`, { method, headers: { authorization: `Bearer ${token}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { ok: r.ok, body: (await r.json()) as { object?: { sha: string } } };
  };
  const at: WithPulls = {
    others: [],
    refuses: null,
    send: async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (request.method !== "GET" || url.pathname !== `/repos/${owner}/${repo}/pulls`) return gitHub.send(request);
      if (url.search !== "?state=open&per_page=100" || request.headers.get("authorization") !== `Bearer ${token}`) return Response.json({ message: "Not Found" }, { status: 404 });
      if (at.refuses) return Response.json({ message: "Resource not accessible by integration" }, { status: at.refuses });
      const own = gitHub.pulls.map((p, i) => ({ number: i + 1, title: p.title, html_url: `https://github.com/${owner}/${repo}/pull/${i + 1}`, base: { ref: p.base }, head: { ref: p.head, repo: { full_name: `${owner}/${repo}` } } }));
      return Response.json([...at.others, ...own.filter((p) => !done.has(p.number)).reverse()]);
    },
    async merge(n) {
      const p = gitHub.pulls[n - 1];
      if (!p || done.has(n)) throw new Error(`There is no open pull request ${n}.`);
      const head = await ask("GET", `/git/ref/heads/${p.head}`);
      const moved = await ask("PATCH", `/git/refs/heads/${p.base}`, { sha: head.body.object!.sha, force: false });
      if (!moved.ok) throw new Error(`Pull request ${n} has conflicts that must be resolved.`);
      done.add(n);
    },
    close: (n) => void done.add(n),
  };
  return at;
}
