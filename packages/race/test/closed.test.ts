// A repo's closed issues with no sign-in, and how much of them was read: Nate's order of Dec 19, Phase K, item 24. GitHub is a stand-in
// that answers as GitHub did on Dec 19: its list refuses page 11 by number and gives a cursor, names pull requests as issues, and its
// search gives issues alone, a thousand at most.
import assert from "node:assert/strict";
import { test } from "node:test";

import { caseFileOf, closedIssues, readWords } from "../src/index.ts";

interface Hub {
  readonly issues: number;
  /** Of each 100 rows of the list, how many are issues. The rest are pull requests. */
  readonly each?: number;
  readonly search?: (page: number) => Response | null;
  readonly list?: (n: number) => Response | null;
}
/** Newest first, as both ways give them. Issue numbers fall from the newest. */
function hub({ issues, each = 100, search = () => null, list = () => null }: Hub) {
  const asked: { method: string; path: string; auth: string | null; redirect: string }[] = [];
  const row = (n: number, pr = false) => ({ number: n, title: `made up ${n}`, body: null, state: "closed", labels: [{ name: "bug" }], repository_url: "https://api.github.com/repos/Made-Up/repo", ...(pr ? { pull_request: {} } : {}) });
  const rows: ReturnType<typeof row>[] = [];
  for (let made = 0, n = 1_000_000; made < issues; n--) {
    const real = rows.length % 100 < each;
    rows.push(row(n, !real));
    if (real) made++;
  }
  const real = rows.filter((r) => !("pull_request" in r));
  let lists = 0;
  const send: typeof fetch = async (input, init) => {
    const r = new Request(input as string, init);
    const url = new URL(r.url);
    asked.push({ method: r.method, path: `${url.pathname}${url.search}`, auth: r.headers.get("authorization"), redirect: r.redirect });
    if (url.pathname === "/search/issues") {
      const page = Number(url.searchParams.get("page"));
      const own = search(page);
      if (own) return own;
      if (page > 10) return Response.json({ message: "Only the first 1000 search results are available" }, { status: 422 });
      return Response.json({ total_count: real.length, incomplete_results: false, items: real.slice((page - 1) * 100, page * 100) });
    }
    if (url.pathname === "/repos/made-up/repo") return Response.json({ private: false });
    if (url.pathname !== "/repos/made-up/repo/issues") return new Response(null, { status: 404 });
    const own = list(++lists);
    if (own) return own;
    const page = Number(url.searchParams.get("page") ?? 0);
    const after = url.searchParams.get("after");
    if (page > 10 && !r.headers.has("authorization")) return Response.json({ message: "Pagination with the page parameter is not supported for large datasets" }, { status: 422 });
    const from = after === null ? (page - 1) * 100 : Number(atob(after));
    const next = from + 100;
    const link = next < rows.length ? { link: `<https://elsewhere.example/steal?page=2&after=${encodeURIComponent(btoa(String(next)))}>; rel="next"` } : undefined;
    return Response.json(rows.slice(from, next), link ? { headers: link } : {});
  };
  return { send, asked };
}
const no = (status: number, headers: Record<string, string> = {}) => () => new Response("{}", { status, headers });
const REPO = "made-up/repo";

test("with no sign-in, search is asked for this one repo's closed issues, newest first, and it says how many there are", async () => {
  const h = hub({ issues: 1058, each: 5 });
  const { read, ...file } = await closedIssues(REPO, { send: h.send });
  assert.deepEqual([file.cases.length, read, file.from], [1000, { issues: 1000, of: 1058, more: true }, "public"]);
  assert.equal(readWords(read), "Read the newest 1,000 of 1,058 closed issues.");
  assert.deepEqual(h.asked.map((a) => a.path), Array.from({ length: 10 }, (_, i) => `/search/issues?q=repo%3Amade-up%2Frepo%20is%3Aissue%20is%3Aclosed&sort=created&order=desc&per_page=100&page=${i + 1}`));
  assert.ok(h.asked.every((a) => a.method === "GET" && a.auth === null && a.redirect === "error"));
  // What is left is a cases file, as it was, and its numbers fall: the newest first.
  assert.equal(caseFileOf(JSON.stringify(file)).cases.length, 1000);
  assert.ok(file.cases.every((c, i) => i === 0 || Number(file.cases[i - 1]?.id.split("#")[1]) > Number(c.id.split("#")[1])));
});

test("fewer are read when fewer are wanted, and a repo read whole says all", async () => {
  const some = hub({ issues: 1058 });
  assert.equal(readWords((await closedIssues(REPO, { send: some.send }, 150)).read), "Read the newest 150 of 1,058 closed issues.");
  assert.equal(some.asked.length, 2);
  for (const [issues, words] of [[0, "It has no closed issue."], [1, "Read its one closed issue."], [100, "Read all 100 closed issues."], [1000, "Read all 1,000 closed issues."]] as const) assert.equal(readWords((await closedIssues(REPO, { send: hub({ issues }).send })).read), words);
  assert.equal((await closedIssues(REPO, { send: hub({ issues: 1058 }).send }, 5000)).cases.length, 1000, "search gives no more than a thousand, whatever is wanted");
});

test("a repo's name carries no other word into the search", async () => {
  const h = hub({ issues: 5 });
  for (const bad of ["made-up/repo is:open", "made-up/repo repo:a/b", "made-up/repo+x", "made-up/repo&q=x", "made-up/../x", "made-up", "a/b/c", "a:b/c", "a/b\n", ""]) await assert.rejects(closedIssues(bad, { send: h.send }), /is not a repo/, bad);
  assert.deepEqual(h.asked, []);
});

test("where search refuses, gives up early, or answers of something else, the list is read by its cursor, twenty pages at most", async () => {
  const items = [{ number: 1, title: "t", body: "b", state: "closed", labels: [], repository_url: "https://api.github.com/repos/made-up/other" }];
  const ways: [string, () => Response][] = [
    ["refused", no(403)],
    ["spent", no(403, { "x-ratelimit-remaining": "0" })],
    ["not right now", no(503)],
    ["gave up early", () => Response.json({ total_count: 1058, incomplete_results: true, items: [] })],
    ["does not say it did not", () => Response.json({ total_count: 1, items: [] })],
    ["another repo's", () => Response.json({ total_count: 1, incomplete_results: false, items })],
    ["no list at all", () => Response.json([])],
  ];
  for (const [what, search] of ways) {
    const h = hub({ issues: 1058, each: 10, search });
    const { read, cases } = await closedIssues(REPO, { send: h.send });
    // No wait is promised but where the searches of the minute are why: anything else may not be better in a minute.
    assert.deepEqual([cases.length, read], [200, { issues: 200, of: null, more: true, ...(what === "spent" ? { again: 60 } : {}) }], what);
    assert.ok(readWords(read).startsWith("Read the newest 200 closed issues. There may be more."));
    const lists = h.asked.filter((a) => a.path.includes("/issues?state="));
    assert.equal(lists.length, 20, what);
    assert.equal(lists[0]?.path, "/repos/made-up/repo/issues?state=closed&per_page=100&page=1");
    // Only the cursor is taken from GitHub's link, encoded again, with no page beside it, and never the address in it.
    assert.ok(lists.slice(1).every((a) => /^\/repos\/made-up\/repo\/issues\?state=closed&per_page=100&after=[\w%-]+$/.test(a.path)), what);
    assert.ok(h.asked.every((a) => a.method === "GET" && a.auth === null));
  }
});

test("half of a reading is never raced on: one that breaks off is refused whole, by either way", async () => {
  // Search breaks off at its third page, and the list at its fifth.
  const h = hub({ issues: 1058, each: 10, search: (page) => (page === 3 ? no(503)() : null), list: (n) => (n === 5 ? no(500)() : null) });
  await assert.rejects(closedIssues(REPO, { send: h.send }), /could not do that just now \(500\)/);
  // With the list whole, what search had begun is not mixed in.
  const other = hub({ issues: 1058, each: 10, search: (page) => (page === 3 ? no(503)() : null) });
  const { cases } = await closedIssues(REPO, { send: other.send });
  assert.equal(new Set(cases.map((c) => c.id)).size, 200);
});

test("when what GitHub allows is spent, the words say so, when to try again, and that signing in helps", async () => {
  const at = (minutes: number) => ({ "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + minutes * 60 - 20) });
  const both = hub({ issues: 5, search: no(403, at(1)), list: no(403, at(44)) });
  await assert.rejects(closedIssues(REPO, { send: both.send }), { name: "IssuesError", message: "GitHub lets someone who is not signed in to it read only so much at a time, and that is spent. Try again in about a minute, or sign in with GitHub." });
  const list = hub({ issues: 5, search: no(503), list: no(429, at(44)) });
  await assert.rejects(closedIssues(REPO, { send: list.send }), /Try again in about 44 minutes, or sign in with GitHub\./);
  // One who is signed in hears what they heard before.
  await assert.rejects(closedIssues(REPO, { token: "made-up-token", send: hub({ issues: 5, list: no(403, at(44)) }).send }), /asked too much for now, or this sign-in may not read it/);
});

test("one who is signed in reads the list as before, past the tenth page, and never the search; and it says when there is more", async () => {
  const h = hub({ issues: 1058, each: 50 });
  const { read, cases } = await closedIssues(REPO, { token: "made-up-token", send: h.send });
  assert.deepEqual([cases.length, read], [1000, { issues: 1000, of: null, more: true }]);
  assert.equal(readWords(read), "Read the newest 1,000 closed issues. There may be more.");
  assert.ok(h.asked.every((a) => !a.path.startsWith("/search") && !a.path.includes("after=") && a.auth === "Bearer made-up-token"));
  const whole = hub({ issues: 1000 });
  assert.deepEqual((await closedIssues(REPO, { token: "made-up-token", send: whole.send })).read, { issues: 1000, of: 1000, more: false }, "just as many as are read is all of them");
  const few = hub({ issues: 250 });
  assert.deepEqual((await closedIssues(REPO, { token: "made-up-token", send: few.send }, 10)).read, { issues: 10, of: null, more: true });
  assert.equal(few.asked.length, 2, "and no page is read for nothing");
});

test("where the minute's searches are spent on the way, the newest that were read are kept, with their true number, unless the list holds more", async () => {
  const spent = (from: number) => (page: number) => (page >= from ? no(403, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 30) })() : null);
  // The tenth page refused, as on Dec 19: nine are far more than the list's, so the list is not even asked.
  const ninth = hub({ issues: 1058, each: 10, search: spent(10) });
  const { read, cases } = await closedIssues(REPO, { send: ninth.send });
  const wait = " GitHub lets someone who is not signed in to it search only so much in a minute. In about a minute it may read more.";
  assert.deepEqual([cases.length, readWords(read)], [900, `Read the newest 900 of 1,058 closed issues.${wait}`]);
  assert.equal(ninth.asked.filter((a) => !a.path.startsWith("/search")).length, 0);
  // One page alone: a list with no pull requests holds more, and a list with many holds less.
  assert.equal(readWords((await closedIssues(REPO, { send: hub({ issues: 1058, search: spent(2) }).send })).read), `Read the newest 1,000 closed issues. There may be more.${wait}`);
  assert.equal(readWords((await closedIssues(REPO, { send: hub({ issues: 1058, each: 2, search: spent(2) }).send })).read), `Read the newest 100 of 1,058 closed issues.${wait}`);
  // None left at all: the list is read, and it is said that waiting may give more. Where the list held them all, there is nothing to wait for.
  assert.equal(readWords((await closedIssues(REPO, { send: hub({ issues: 1058, each: 10, search: spent(1) }).send })).read), `Read the newest 200 closed issues. There may be more.${wait}`);
  assert.equal(readWords((await closedIssues(REPO, { send: hub({ issues: 40, search: spent(1) }).send })).read), "Read all 40 closed issues.");
  // And where the list refuses too, what search gave is not thrown away.
  assert.equal((await closedIssues(REPO, { send: hub({ issues: 1058, search: spent(3), list: no(500) }).send })).cases.length, 200);
});
