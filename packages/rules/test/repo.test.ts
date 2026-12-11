// One suite, three places a ruleset is kept: a disk, a browser's folder, and GitHub, the last two as stand-ins.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { after, test } from "node:test";

import { diskRepo } from "../src/disk.ts";
import { folderRepo, type DirHandle, type FileHandle } from "../src/folder.ts";
import { githubRepo } from "../src/github.ts";
import { giveYes, isRulesetFile, Moved, readRuleset, RepoError, type Repo } from "../src/index.ts";
import { wordsFingerprint, parseRule } from "@eve-lines/shapes";
import { accepted, files, given, OWNER, ruleOf } from "./made-up.ts";
import { standInGitHub } from "./stand-in-github.ts";

const TOKEN = "made-up-token-of-one-sign-in";
const START = files({ size: accepted("size"), draft: ruleOf("draft") }, { "README.md": "Not a ruleset's file. é ✓", "rules/size/eve/size.ts": "// its mount é ✓\n", "cases/secret.json": "someone's words" });

interface Place {
  readonly repo: Repo;
  /** Every file there now, the ruleset's and any other. */
  all(): Record<string, string>;
  /** Every folder in rules/, empty or not. A git tree has none that is empty. */
  folders(): string[];
  someoneElse(path: string, text: string): void;
}

const temps: string[] = [];
after(() => temps.forEach((t) => rmSync(t, { recursive: true, force: true })));

const PLACES: Record<string, () => Place> = {
  disk() {
    const root = mkdtempSync(join(tmpdir(), "lines-rules-"));
    temps.push(root);
    const put = (path: string, text: string) => {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    };
    for (const [path, text] of Object.entries(START)) put(path, text);
    return {
      repo: diskRepo(root),
      all: () => Object.fromEntries(readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => [relative(root, join(e.parentPath, e.name)).replaceAll("\\", "/"), readFileSync(join(e.parentPath, e.name), "utf8")])),
      folders: () => readdirSync(join(root, "rules"), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name),
      someoneElse: put,
    };
  },

  "browser folder"() {
    type Node = Map<string, Node | string>;
    const top: Node = new Map();
    const put = (path: string, text: string) => {
      const parts = path.split("/");
      let d = top;
      for (const p of parts.slice(0, -1)) {
        if (!d.has(p)) d.set(p, new Map());
        d = d.get(p) as Node;
      }
      d.set(parts.at(-1) as string, text);
    };
    for (const [path, text] of Object.entries(START)) put(path, text);
    const missing = (name: string) => Object.assign(new Error(name), { name: "NotFoundError" });
    const wrong = (name: string) => Object.assign(new Error(name), { name: "TypeMismatchError" });
    const handle = (node: Node): DirHandle => ({
      kind: "directory",
      async getDirectoryHandle(name, how) {
        if (!node.has(name)) {
          if (!how?.create) throw missing(name);
          node.set(name, new Map());
        }
        const found = node.get(name);
        if (typeof found === "string") throw wrong(name);
        return handle(found as Node);
      },
      async getFileHandle(name, how): Promise<FileHandle> {
        if (!node.has(name)) {
          if (!how?.create) throw missing(name);
          node.set(name, "");
        }
        if (typeof node.get(name) !== "string") throw wrong(name);
        return {
          kind: "file",
          getFile: async () => ({ text: async () => node.get(name) as string }),
          createWritable: async () => {
            let next = "";
            return { write: async (text) => void (next += text), close: async () => void node.set(name, next) };
          },
        };
      },
      async *entries() {
        for (const [name, found] of node) yield [name, { kind: typeof found === "string" ? "file" : "directory" }];
      },
      async removeEntry(name) {
        const found = node.get(name);
        if (found === undefined) throw missing(name);
        // A browser refuses to take out a folder with anything in it, unless it is asked to.
        if (typeof found !== "string" && found.size > 0) throw Object.assign(new Error(name), { name: "InvalidModificationError" });
        node.delete(name);
      },
    });
    const list = (node: Node, at = ""): [string, string][] => [...node].flatMap(([name, n]) => (typeof n === "string" ? [[`${at}${name}`, n] as [string, string]] : list(n, `${at}${name}/`)));
    return { repo: folderRepo(handle(top)), all: () => Object.fromEntries(list(top)), folders: () => [...(top.get("rules") as Node)].filter(([, n]) => typeof n !== "string").map(([name]) => name), someoneElse: put };
  },

  GitHub() {
    const hub = standInGitHub(START, { token: TOKEN, owner: "made-up", repo: "lines", branch: "release/one" });
    return {
      repo: githubRepo({ token: TOKEN, owner: "made-up", repo: "lines", branch: "release/one", send: hub.send }),
      all: () => ({ ...hub.files() }),
      folders: () => [...new Set(Object.keys(hub.files()).map((p) => /^rules\/([^/]+)\//.exec(p)?.[1]).filter((p) => p !== undefined))],
      someoneElse: (path, text) => hub.someoneElse(path, text),
    };
  },
};

const words = async () => wordsFingerprint(parseRule(ruleOf("size")));

for (const [name, open] of Object.entries(PLACES)) {
  test(`${name}: it reads the ruleset and nothing else, and a yes written there reads back`, async () => {
    const place = open();
    const { files: read, at } = await place.repo.read();
    assert.deepEqual(Object.keys(read).sort(), Object.keys(START).filter(isRulesetFile).sort());
    assert.equal(read["rules/size/eve/size.ts"], START["rules/size/eve/size.ts"], "letters past ASCII come through");
    assert.ok(!("cases/secret.json" in read) && !("README.md" in read));

    const r = await giveYes(read, { kind: "off", rule: "size" }, given());
    assert.ok(r.ok);
    const wrote = await place.repo.write(r, at);
    const now = await place.repo.read();
    assert.equal(now.at, wrote.at);
    assert.notEqual(now.at, at);
    assert.equal((await readRuleset(now.files)).rules.find((x) => x.id === "size")?.off, true);
    assert.equal(place.all()["README.md"], START["README.md"], "a file that is not the ruleset's is left as it was");
  });

  test(`${name}: a yes to rules that changed since they were read writes nothing, and says so with a code`, async () => {
    const place = open();
    const { files: read, at } = await place.repo.read();
    const r = await giveYes(read, { kind: "off", rule: "size" }, given());
    assert.ok(r.ok);
    place.someoneElse("rules/size/rule.json", `${JSON.stringify(accepted("size", { question: "Made up: changed?" }))}\n`);
    const before = place.all();
    await assert.rejects(place.repo.write(r, at), (e) => e instanceof Moved && e.stale && /changed since you looked/.test(e.message));
    assert.deepEqual(place.all(), before);
  });

  test(`${name}: a deleted rule's folder goes whole, its neighbor stays, and nothing outside the ruleset is ever written`, async () => {
    const place = open();
    const { files: read, at } = await place.repo.read();
    const r = await giveYes(read, { kind: "delete", rule: "size", words: await words() }, given());
    assert.ok(r.ok);
    const { at: next } = await place.repo.write(r, at);
    const all = place.all();
    assert.deepEqual(Object.keys(all).filter((p) => p.startsWith("rules/size")), []);
    assert.deepEqual(place.folders(), ["draft"], "no empty folder is left");
    assert.ok(all["rules/draft/rule.json"] && all["rules/yeses.json"]);
    for (const path of ["README.md", "rules/../README.md", "scripts/x.mjs", "agents/brief/agent/agent.ts", ".github/workflows/x.yml", "rules//x"]) {
      await assert.rejects(place.repo.write({ files: { [path]: "x" }, message: "x" }, next), /not one of the ruleset's files/, path);
    }
    assert.deepEqual(place.all(), all);
  });
}

test("GitHub: a yes is one commit, by its message, never by force; or a pull request, when asked, and the branch does not move", async () => {
  const hub = standInGitHub(START, { token: TOKEN, owner: "made-up", repo: "lines" });
  const place = { token: TOKEN, owner: "made-up", repo: "lines", branch: "main", send: hub.send };
  const repo = githubRepo(place);
  const { files: read, at } = await repo.read();
  const r = await giveYes(read, { kind: "off", rule: "size" }, given());
  assert.ok(r.ok);
  const asked = await githubRepo({ ...place, pullRequest: true }).write(r, at);
  assert.match(asked.url ?? "", /\/pull\/1$/);
  assert.deepEqual(hub.messages(), ["Start"]);
  assert.match(hub.pulls[0]?.head ?? "", /^lines\/size-off-[a-f0-9]{7}$/);
  assert.equal(hub.pulls[0]?.base, "main");

  const wrote = await repo.write(r, at);
  assert.match(wrote.url ?? "", /\/commit\//);
  assert.deepEqual(hub.messages(), [`rules/size: off, by ${OWNER} at 2026-12-10T12:00:00-08:00`, "Start"]);
});

test("GitHub: a branch that moves between the look and the push is never overwritten", async () => {
  const hub = standInGitHub(START, { token: TOKEN, owner: "made-up", repo: "lines" });
  // Someone else's commit lands after the last look, just before the branch is moved.
  const send: typeof fetch = async (input, init) => {
    if (init?.method === "PATCH") hub.someoneElse("rules/draft/rule.json", "theirs");
    return hub.send(input, init);
  };
  const repo = githubRepo({ token: TOKEN, owner: "made-up", repo: "lines", branch: "main", send });
  const { files: read, at } = await repo.read();
  const r = await giveYes(read, { kind: "off", rule: "size" }, given());
  assert.ok(r.ok);
  await assert.rejects(repo.write(r, at), Moved);
  // A pull request moves no branch, so only the look can catch it.
  await assert.rejects(githubRepo({ token: TOKEN, owner: "made-up", repo: "lines", branch: "main", send, pullRequest: true }).write(r, at), Moved);
  assert.deepEqual(hub.pulls, []);
  assert.equal(hub.files()["rules/draft/rule.json"], "theirs");
  assert.equal(hub.files()["rules/yeses.json"], START["rules/yeses.json"]);
});

test("GitHub: a branch that takes no direct commits is said as that, and never as rules that changed", async () => {
  const hub = standInGitHub(START, { token: TOKEN, owner: "made-up", repo: "lines" });
  const send: typeof fetch = async (input, init) => (init?.method === "PATCH" ? Response.json({ message: "Protected branch update failed" }, { status: 422 }) : hub.send(input, init));
  const repo = githubRepo({ token: TOKEN, owner: "made-up", repo: "lines", branch: "main", send });
  const { files: read, at } = await repo.read();
  const r = await giveYes(read, { kind: "off", rule: "size" }, given());
  assert.ok(r.ok);
  await assert.rejects(repo.write(r, at), (e) => e instanceof RepoError && !e.stale && /pull request/.test(e.message));
});

test("disk: a write that stops halfway keeps the yes on record, says why in words, and leaves nothing behind", async () => {
  const place = PLACES.disk!();
  const { files: read, at } = await place.repo.read();
  const r = await giveYes(read, { kind: "accept", rule: "draft", words: await wordsFingerprint(parseRule(ruleOf("draft"))) }, given());
  assert.ok(r.ok);
  assert.equal(Object.keys(r.files)[0], "rules/yeses.json", "the record of it is written first");
  // Its file cannot be replaced: a folder sits where it would go.
  const bad = { ...r, files: { ...r.files, "rules/draft": "no" } };
  await assert.rejects(place.repo.write(bad, at), (e) => e instanceof RepoError && /could not be written/.test(e.message));
  assert.match(place.all()["rules/yeses.json"] ?? "", /"accept"/);
  assert.deepEqual(Object.keys(place.all()).filter((p) => p.endsWith(".new")), []);
});

test("GitHub: what it says when it refuses is in plain words, and never holds the token; a bad name is refused before any call", async () => {
  const hub = standInGitHub(START, { token: TOKEN, owner: "made-up", repo: "lines" });
  const place = { token: TOKEN, owner: "made-up", repo: "lines", branch: "main", send: hub.send };
  await assert.rejects(githubRepo({ ...place, token: "another-token-entirely" }).read(), (e: Error) => /did not take the sign-in/.test(e.message) && !e.message.includes("another-token") && e.cause === undefined);
  await assert.rejects(githubRepo({ ...place, branch: "nope" }).read(), /no such place/);
  await assert.rejects(githubRepo({ ...place, send: async () => new Response(null, { status: 403 }) }).read(), /said no/);
  await assert.rejects(githubRepo({ ...place, send: async () => { throw new Error(`could not send ${TOKEN}`); } }).read(), (e: Error) => /could not be reached/.test(e.message) && !e.message.includes(TOKEN) && e.cause === undefined);
  const calls = hub.calls.length;
  for (const bad of [{ owner: "../x" }, { repo: ".." }, { repo: "a/b" }, { branch: "../main" }, { branch: "a b" }, { branch: "" }]) assert.throws(() => githubRepo({ ...place, ...bad }), /is not a/, JSON.stringify(bad));
  assert.equal(hub.calls.length, calls);
});
