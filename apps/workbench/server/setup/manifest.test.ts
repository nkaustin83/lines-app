// Every GitHub path the Brief and the rules writer call through Lines' own App, read from their code, is one a permission the
// manifest asks for covers: C12 break 6, Dec 17, when copy 2's Brief got 403 to reading the issues. A new path with no permission
// here fails, and so does one this test cannot place, so the next missing one is caught before a stranger's Brief meets it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { manifestFor } from "./manifest.ts";

const ROOT = new URL("../../../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, ROOT), "utf8");

/** Each call as "METHOD /path", the path under /repos/{owner}/{repo}. */
const calls = (): string[] => {
  const found: string[] = [];
  // The Brief: callGitHub("GET", `/repos/${repo}/issues?...`).
  for (const m of read("agents/brief/agent/lib/github.ts").matchAll(/callGitHub\("([A-Z]+)", `\/repos\/\$\{[^}]+\}([^`?]*)/g)) found.push(`${m[1]} ${m[2]}`);
  // The rules writer: ask<...>("GET", `/git/ref/heads/${branch}`, ...), its paths under the repo already.
  for (const m of read("packages/rules/src/github.ts").matchAll(/ask(?:<[^(]*?>)?\("([A-Z]+)", [`"]([^`"?]+)/g)) found.push(`${m[1]} ${m[2]}`);
  return found;
};

/** The permission a path needs, by GitHub's own grouping; null for one this test does not know. */
const needs = (path: string): string | null =>
  /^\/issues(\/|$)/.test(path) ? "issues" : /^\/git\//.test(path) || /^\/contents\//.test(path) ? "contents" : /^\/pulls(\/|$)/.test(path) ? "pull_requests" : path === "" ? "metadata" : null;

const covered = (permissions: Record<string, "read" | "write">, call: string): boolean => {
  const [method, path] = call.split(" ") as [string, string];
  const want = needs(path);
  const have = want ? permissions[want] : undefined;
  return have === "write" || (have === "read" && method === "GET");
};

test("the code is read: the Brief's issue calls and the rules writer's commit and pull request are all found", () => {
  const found = calls();
  for (const call of ["GET /issues", "GET /issues/${at.number}", "POST /issues/${number}/labels", "GET /git/ref/heads/${branch}", "POST /git/commits", "PATCH /git/refs/heads/${branch}", "POST /pulls"]) {
    assert.ok(found.includes(call), `${call} not found in ${JSON.stringify(found)}`);
  }
  // Whatever the Brief names the label it takes off: a Flag's yes takes off the one named after the rule.
  assert.ok(found.some((c) => c.startsWith("DELETE /issues/${number}/labels/")), `no label is taken off in ${JSON.stringify(found)}`);
});

test("every GitHub path the Brief and the rules writer call is covered by a permission the manifest asks for", () => {
  const found = calls();
  for (const call of found) assert.notEqual(needs(call.split(" ")[1]!), null, `no permission is known for ${call}: place it here and in manifest.ts`);
  const pr = manifestFor({ origin: "https://lines.example", owner: "ada", via: "pr", port: 1 }).default_permissions;
  for (const call of found) assert.ok(covered(pr, call), `the manifest does not cover ${call}`);
  // Committing straight to the branch needs everything but pull requests.
  const commit = manifestFor({ origin: "https://lines.example", owner: "ada", via: "commit", port: 1 }).default_permissions;
  for (const call of found.filter((c) => !c.includes("/pulls"))) assert.ok(covered(commit, call), `the manifest does not cover ${call}`);
});

test("the manifest asks for exactly these, and no more", () => {
  for (const via of [undefined, "commit", "pr"] as const) {
    const { default_permissions, default_events } = manifestFor({ origin: "https://lines.example", owner: "ada", via, port: 1 });
    assert.deepEqual(default_permissions, { contents: "write", issues: "write", metadata: "read", ...(via === "pr" ? { pull_requests: "write" } : {}) });
    assert.deepEqual(default_events, []);
  }
});
