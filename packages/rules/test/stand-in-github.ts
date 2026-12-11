// A stand-in GitHub, in memory: just the calls githubRepo makes, as GitHub answers them, with a repo whose every commit is
// kept. It takes one token and refuses any other. For tests alone: nothing here reaches a network.
import { createHash, randomBytes } from "node:crypto";

type Tree = Readonly<Record<string, string>>;
export interface StandIn {
  /** In place of fetch. */
  readonly send: typeof fetch;
  /** The files at a branch's tip. */
  files(branch?: string): Tree;
  /** A branch's commit messages, newest first. */
  messages(branch?: string): string[];
  readonly pulls: { title: string; head: string; base: string }[];
  /** Every call made, as "GET /repos/..." */
  readonly calls: string[];
  /** Commits a file straight to the branch, as someone else would. */
  someoneElse(path: string, text: string, branch?: string): void;
}

export function standInGitHub(start: Tree, { token, owner, repo, branch = "main" }: { token: string; owner: string; repo: string; branch?: string }): StandIn {
  const blobs = new Map<string, string>();
  const trees = new Map<string, Tree>();
  const commits = new Map<string, { tree: string; parent: string | null; message: string }>();
  const refs = new Map<string, string>();
  const pulls: StandIn["pulls"] = [];
  const calls: string[] = [];
  const sha = (kind: string, text: string) => createHash("sha1").update(`${kind}\0${text}`).digest("hex");
  const putBlob = (text: string) => {
    const id = sha("blob", text);
    blobs.set(id, text);
    return id;
  };
  const putTree = (files: Tree) => {
    const id = sha("tree", JSON.stringify(Object.entries(files).sort()));
    trees.set(id, files);
    return id;
  };
  const putCommit = (tree: string, parent: string | null, message: string) => {
    const id = sha("commit", tree + parent + message + randomBytes(4).toString("hex"));
    commits.set(id, { tree, parent, message });
    return id;
  };
  refs.set(branch, putCommit(putTree(start), null, "Start"));

  const answer = (status: number, body: unknown) => Response.json(body, { status });
  const descends = (from: string, to: string) => {
    for (let at: string | null = from; at !== null; at = commits.get(at)?.parent ?? null) if (at === to) return true;
    return false;
  };
  const filesAt = (name: string) => trees.get(commits.get(refs.get(name) ?? "")?.tree ?? "") ?? {};

  const send: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const { pathname } = new URL(request.url);
    calls.push(`${request.method} ${pathname}`);
    if (request.headers.get("authorization") !== `Bearer ${token}`) return answer(401, { message: "Bad credentials" });
    const root = `/repos/${owner}/${repo}`;
    if (!pathname.startsWith(`${root}/`)) return answer(404, { message: "Not Found" });
    const path = decodeURIComponent(pathname.slice(root.length));
    const body = request.method === "GET" ? {} : ((await request.json()) as Record<string, never>);
    const on = (method: string, shape: RegExp) => (request.method === method ? shape.exec(path) : null);

    let m = on("GET", /^\/git\/ref\/heads\/(.+)$/);
    if (m) {
      const at = refs.get(m[1] as string);
      return at ? answer(200, { ref: `refs/heads/${m[1]}`, object: { type: "commit", sha: at } }) : answer(404, { message: "Not Found" });
    }
    m = on("GET", /^\/git\/commits\/([a-f0-9]{40})$/);
    if (m) {
      const c = commits.get(m[1] as string);
      return c ? answer(200, { sha: m[1], tree: { sha: c.tree }, message: c.message }) : answer(404, { message: "Not Found" });
    }
    m = on("GET", /^\/git\/trees\/([a-f0-9]{40})$/);
    if (m) {
      const t = trees.get(m[1] as string);
      return t ? answer(200, { sha: m[1], truncated: false, tree: Object.entries(t).map(([p, text]) => ({ path: p, mode: "100644", type: "blob", sha: putBlob(text) })) }) : answer(404, { message: "Not Found" });
    }
    m = on("GET", /^\/git\/blobs\/([a-f0-9]{40})$/);
    if (m) {
      const text = blobs.get(m[1] as string);
      // GitHub wraps base64 at 60 letters a line.
      return text === undefined ? answer(404, { message: "Not Found" }) : answer(200, { sha: m[1], encoding: "base64", content: (Buffer.from(text, "utf8").toString("base64").match(/.{1,60}/g) ?? []).join("\n") });
    }
    if (on("POST", /^\/git\/trees$/)) {
      const { base_tree, tree } = body as unknown as { base_tree: string; tree: { path: string; content?: string; sha?: null }[] };
      const next: Record<string, string> = { ...(trees.get(base_tree) ?? {}) };
      for (const e of tree) {
        if (e.sha === null) {
          // GitHub refuses to take out what is not there.
          if (!Object.hasOwn(next, e.path)) return answer(422, { message: "GitRPC::BadObjectState" });
          delete next[e.path];
        } else next[e.path] = e.content ?? "";
      }
      return answer(201, { sha: putTree(next) });
    }
    if (on("POST", /^\/git\/commits$/)) {
      const { message, tree, parents } = body as unknown as { message: string; tree: string; parents: string[] };
      if (!trees.has(tree) || !commits.has(parents[0] ?? "")) return answer(422, { message: "Tree SHA does not exist" });
      const id = putCommit(tree, parents[0] ?? null, message);
      return answer(201, { sha: id, html_url: `https://github.com/${owner}/${repo}/commit/${id}` });
    }
    m = on("PATCH", /^\/git\/refs\/heads\/(.+)$/);
    if (m) {
      const { sha: to, force } = body as unknown as { sha: string; force: boolean };
      const at = refs.get(m[1] as string);
      if (!at) return answer(422, { message: "Reference does not exist" });
      if (!force && !descends(to, at)) return answer(422, { message: "Update is not a fast forward" });
      refs.set(m[1] as string, to);
      return answer(200, { object: { sha: to } });
    }
    if (on("POST", /^\/git\/refs$/)) {
      const { ref, sha: to } = body as unknown as { ref: string; sha: string };
      const name = ref.replace(/^refs\/heads\//, "");
      if (refs.has(name)) return answer(422, { message: "Reference already exists" });
      refs.set(name, to);
      return answer(201, { ref, object: { sha: to } });
    }
    if (on("POST", /^\/pulls$/)) {
      const { title, head, base } = body as unknown as { title: string; head: string; base: string };
      if (!refs.has(head) || !refs.has(base)) return answer(422, { message: "Validation Failed" });
      pulls.push({ title, head, base });
      return answer(201, { number: pulls.length, html_url: `https://github.com/${owner}/${repo}/pull/${pulls.length}` });
    }
    return answer(404, { message: "Not Found" });
  };

  return {
    send,
    pulls,
    calls,
    files: (name = branch) => filesAt(name),
    messages: (name = branch) => {
      const out: string[] = [];
      for (let at: string | null = refs.get(name) ?? null; at !== null; at = commits.get(at)?.parent ?? null) out.push(commits.get(at)?.message ?? "");
      return out;
    },
    someoneElse: (path, text, name = branch) => void refs.set(name, putCommit(putTree({ ...filesAt(name), [path]: text }), refs.get(name) ?? null, "Someone else's")),
  };
}
