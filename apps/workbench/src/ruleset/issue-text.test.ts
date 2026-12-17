// An issue's markdown, read into blocks for the label page: Nate's look, Dec 16, "When i hit label cases, the bug was the output."
import assert from "node:assert/strict";
import { test } from "node:test";

import { inlineOf, issueBlocks, issueHref } from "./issue-text.ts";

/** An eve bug report, as such an issue is written: what made the label page read as Lines' own error. */
const BUG = [
  "## Summary",
  "",
  "A Next.js app using `withEve` works on eve 1.11.0.",
  "",
  "## Error (1.15.0, POST /eve/v1/session)",
  "",
  "```",
  "Error: Cannot find module 'eve'",
  "Require stack:",
  "- /var/task/_libs/eve140.mjs",
  "    at require.resolve (node:internal/modules/helpers:175:31)",
  "```",
  "",
  "## By version",
  "",
  "- 1.11.0: works.",
  "- 1.12.0: **every** request fails.",
].join("\n");

test("headings, paragraphs, lists, and code are each read as such", () => {
  const b = issueBlocks(BUG);
  assert.deepEqual(b.map((x) => x.kind), ["heading", "paragraph", "heading", "code", "heading", "list"]);
  const code = b[3]!;
  assert.equal(code.kind === "code" && code.text, "Error: Cannot find module 'eve'\nRequire stack:\n- /var/task/_libs/eve140.mjs\n    at require.resolve (node:internal/modules/helpers:175:31)");
  const list = b[5]!;
  assert.equal(list.kind === "list" && list.items.length, 2);
  assert.deepEqual(list.kind === "list" && list.items[1], [{ kind: "text", text: "1.12.0: " }, { kind: "strong", text: "every" }, { kind: "text", text: " request fails." }]);
});

test("code is kept whole and as written: no mark inside it is read", () => {
  const [b] = issueBlocks("```ts\nconst a = `x`; // **not strong** [not](https://a.example)\n```");
  assert.deepEqual(b, { kind: "code", lang: "ts", text: "const a = `x`; // **not strong** [not](https://a.example)" });
  // An unclosed fence keeps the rest as code.
  assert.equal(issueBlocks("```\nstill code\n## not a heading")[0]?.kind, "code");
});

test("nothing in an issue is ever HTML, and a link is kept only when it is https", () => {
  assert.deepEqual(inlineOf("<script>alert(1)</script>"), [{ kind: "text", text: "<script>alert(1)</script>" }]);
  assert.deepEqual(inlineOf("[x](javascript:alert(1))"), [{ kind: "text", text: "[x](javascript:alert(1)" }, { kind: "text", text: ")" }]);
  assert.deepEqual(inlineOf("[x](http://a.example)"), [{ kind: "text", text: "[x](http://a.example)" }]);
  assert.deepEqual(inlineOf("see [the docs](https://a.example/d)"), [{ kind: "text", text: "see " }, { kind: "link", text: "the docs", href: "https://a.example/d" }]);
});

test("an issue's own name gives its number, its repo, and its page on GitHub, and nothing else does", () => {
  assert.deepEqual(issueHref("vercel/eve#123"), { repo: "vercel/eve", number: "123", href: "https://github.com/vercel/eve/issues/123" });
  for (const bad of ["vercel/eve", "vercel/eve#x", "javascript:alert(1)#1", "a/b/c#1"]) assert.equal(issueHref(bad), null, bad);
});
