// A press that asks, and the yes that answers it, through the door as the page gives them. The door reads the rules again before each
// press, so the question comes only after a read, and so does what the yes is held to. Time here is made up: each read takes what it is given.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock, test } from "node:test";

import type { Inbox } from "../hosted/hosted-place.ts";
import { yesesFor } from "./made-up-folder.ts";
import type { OpenPull } from "./place.ts";
import { readRuleset } from "./read.ts";
import { rulesDoor } from "./rules-door.ts";
import type { Change, Labels } from "./ruleset.ts";

const ruleFile = (id: string) => JSON.stringify({ ...JSON.parse(readFileSync(new URL(`../../../../rules/${id}/rule.json`, import.meta.url), "utf8")), acceptedBy: "nate", acceptedAt: "2026-12-22T22:35:00Z" });
const [TYPE, PRIORITY] = [ruleFile("type"), ruleFile("priority")];
const NATE = { kind: "person", id: "nate", name: "Nate" } as const;
const LABELS: Labels = { project: "eve", workflow: "new-issues", type: "label", tags: [] };
const SOON = "That press came within half a second of the ask, so it asks again.";
const CHANGED = "The rule changed while you read this, so it asks again.";

/** What one read finds, and how long it takes. The last one given is found by every read after it. */
type Found = { ms?: number; behind?: readonly string[]; pulls?: readonly OpenPull[]; type?: string; fails?: boolean };
const setUp = async (t: { after(end: () => void): void }, ...reads: Found[]) => withInbox(t, undefined, ...reads);
const withInbox = async (t: { after(end: () => void): void }, inbox: Inbox | undefined, ...reads: Found[]) => {
  mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-22T22:40:00Z") });
  t.after(() => mock.timers.reset());
  const wrote: string[] = [];
  const filesOf = async (type = TYPE): Promise<Record<string, string>> => ({ "rules/type/rule.json": type, "rules/priority/rule.json": PRIORITY, ...(await yesesFor(type, PRIORITY)) });
  let n = 0;
  const m = new Map<string, string>();
  const door = rulesDoor({
    built: await readRuleset(await filesOf(), null, "nate"),
    me: NATE,
    owner: "nate",
    drafter: "A test",
    ...(inbox ? { inbox } : {}),
    store: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) },
    // Never the next look by itself: each read here is one a press makes.
    wait: () => new Promise(() => {}),
    host: {
      place: {
        read: async () => {
          const found = reads[Math.min(n++, reads.length - 1)] ?? {};
          mock.timers.tick(found.ms ?? 0);
          if (found.fails) throw new Error("GitHub could not be read just now");
          return { files: await filesOf(found.type), answers: null, behind: found.behind, pulls: found.pulls };
        },
        convert: async (d) => (wrote.push(`convert ${d.rule.id}: ${d.rule.question}`), "Done."),
        press: async (rule, what) => (wrote.push(`${what} ${rule.id}`), "Done."),
      },
      line: () => ({ says: "", press: null }),
      pressed: async () => {},
    },
  });
  // The page's own first read, as it opens.
  await door.settled?.();
  const press = (what: Change, yes: boolean, id = "type") => door.change(`rule:${id}`, what, yes);
  /** A draft that Convert would put over a rule Rules holds. */
  const draft = (id = "type", question = "Pick another way.") => door.start({ ...JSON.parse(id === "type" ? TYPE : PRIORITY), question, acceptedBy: null, acceptedAt: null }, LABELS);
  return { door, press, draft, wrote, later: (ms: number) => mock.timers.tick(ms) };
};
const says = (got: { outcome: string; says?: string; why?: string }) => `${got.outcome}: ${got.says ?? got.why}`;

test("a yes 600 ms after the first press, where the question came 250 ms after it: too soon, said in words, and nothing is saved", async (t) => {
  const { press, wrote, later } = await setUp(t, {}, { ms: 250 }, { ms: 50 });
  assert.match(says(await press("off", false)), /^asks: Turn off type\?/);
  later(350);
  assert.ok(says(await press("off", true)).startsWith(`asks: ${SOON}`));
  assert.deepEqual(wrote, []);
});

test("a yes 600 ms after the question is a yes, however slow either read is", async (t) => {
  for (const [first, second] of [[0, 0], [5000, 0], [0, 5000], [5000, 5000]] as const) {
    const { press, wrote, later } = await setUp(t, {}, { ms: first }, { ms: second });
    await press("off", false);
    later(600);
    assert.equal(says(await press("off", true)), "done: Done.");
    assert.deepEqual(wrote, ["off type"]);
    mock.timers.reset();
  }
});

test("a yes 20 ms after the question is too soon, and the read it waits for does not make it later", async (t) => {
  const { press, wrote, later } = await setUp(t, {}, {}, { ms: 900 });
  await press("off", false);
  later(20);
  assert.ok(says(await press("off", true)).startsWith(`asks: ${SOON}`));
  assert.deepEqual(wrote, []);
});

const PULL: OpenPull = { rule: "type", kind: "sign", url: "https://github.com/made-up/rules/pull/1" };
for (const [what, asked, answered] of [
  ["its last change went live", { behind: ["type"] }, { behind: [] }],
  ["its last change is late", { behind: ["type"] }, { behind: ["type"], ms: 11 * 60_000 }],
  ["GitHub says its pull request is open", {}, { pulls: [PULL] }],
  ["GitHub does not say what is open", { pulls: [PULL] }, {}],
] as [string, Found, Found][]) {
  test(`a read that changes nothing the owner decides on leaves the yes a yes: ${what}`, async (t) => {
    const { press, wrote, later } = await setUp(t, asked, asked, answered);
    await press("off", false);
    later(600);
    assert.equal(says(await press("off", true)), "done: Done.");
    assert.deepEqual(wrote, ["off type"]);
  });
}

test("a rule whose words changed since the question asks again, says why, and the next yes is a yes", async (t) => {
  const other = JSON.stringify({ ...JSON.parse(TYPE), question: "Pick again." });
  const { press, wrote, later } = await setUp(t, {}, {}, { type: other });
  await press("off", false);
  later(600);
  assert.ok(says(await press("off", true)).startsWith(`asks: ${CHANGED} It is still on. Turn off type?`));
  assert.deepEqual(wrote, []);
  later(600);
  assert.equal(says(await press("off", true)), "done: Done.");
});

test("two questions open at once: the yes to the first asks again, and says why", async (t) => {
  const { press, wrote, later } = await setUp(t, {});
  await press("off", false, "type");
  later(600);
  await press("off", false, "priority");
  later(600);
  assert.ok(says(await press("off", true, "type")).startsWith("asks: Something else was pressed since this was asked, so it asks again. It is still on. Turn off type?"));
  assert.deepEqual(wrote, []);
});

test("a question asked over the rules as last read, since GitHub did not answer, takes its yes once GitHub answers the same", async (t) => {
  const { press, wrote, later } = await setUp(t, {}, { fails: true }, {});
  await press("off", false);
  later(600);
  assert.equal(says(await press("off", true)), "done: Done.");
  assert.deepEqual(wrote, ["off type"]);
});

// Convert, where it would replace a rule. There the same button asks and answers, so any press of it over the same words is a yes.
const REPLACES = "Rules already holds type, and Convert would replace its words.";

test("Convert: a yes 20 ms after the question is too soon, though the read before the question was slow", async (t) => {
  const { door, draft, wrote, later } = await setUp(t, {}, { ms: 900 }, {});
  const key = draft();
  assert.ok(says(await door.convert(key)).startsWith(`asks: ${REPLACES}`));
  later(20);
  assert.ok(says(await door.convert(key)).startsWith(`asks: ${SOON} ${REPLACES}`));
  assert.deepEqual(wrote, []);
});

test("Convert: a yes 600 ms after the question is a yes, however slow either read is", async (t) => {
  for (const [first, second] of [[0, 0], [5000, 0], [0, 5000], [5000, 5000]] as const) {
    const { door, draft, wrote, later } = await setUp(t, {}, { ms: first }, { ms: second });
    const key = draft();
    await door.convert(key);
    later(600);
    assert.equal(says(await door.convert(key)), "done: Done.");
    assert.deepEqual(wrote, ["convert type: Pick another way."]);
    mock.timers.reset();
  }
});

test("Convert: the rule in Rules changed since the question, so it asks again, says why, and the next yes is a yes", async (t) => {
  const other = JSON.stringify({ ...JSON.parse(TYPE), question: "Pick again." });
  const { door, draft, wrote, later } = await setUp(t, {}, {}, { type: other });
  const key = draft();
  await door.convert(key);
  later(600);
  assert.ok(says(await door.convert(key)).startsWith(`asks: The rule in Rules changed while you read this, so it asks again. ${REPLACES}`));
  assert.deepEqual(wrote, []);
  later(600);
  assert.equal(says(await door.convert(key)), "done: Done.");
});

test("Convert: the draft changed since the question, in its words or only its labels, so it asks again and says why", async (t) => {
  const { door, draft, wrote, later } = await setUp(t, {});
  const key = draft();
  await door.convert(key);
  const { rule, labels } = door.now().items.find((i) => i.key === key)!;
  for (const [r, l] of [[{ ...rule, question: "Pick a third way." }, labels], [{ ...rule, question: "Pick a third way." }, { ...labels, tags: ["old"] }]] as [typeof rule, Labels][]) {
    door.save(key, r, l);
    later(600);
    assert.ok(says(await door.convert(key)).startsWith(`asks: This draft is not the same as the one it asked about, so it asks again. ${REPLACES}`));
  }
  assert.deepEqual(wrote, []);
});

test("Convert: another rule's question came in between, so it asks again and says why", async (t) => {
  const { door, draft, wrote, later } = await setUp(t, {});
  const [key, other] = [draft(), draft("priority")];
  await door.convert(key);
  later(600);
  assert.ok(says(await door.convert(other)).startsWith("asks: Rules already holds priority,"));
  later(600);
  assert.ok(says(await door.convert(key)).startsWith(`asks: Something else was pressed since this was asked, so it asks again. ${REPLACES}`));
  assert.deepEqual(wrote, []);
});

test("Convert: two drafts sent with the same words, and the second pressed 20 ms after the first asked: too soon, though the server was slow to let it go", async (t) => {
  const words = { rule: { ...JSON.parse(TYPE), question: "Pick another way.", acceptedBy: null, acceptedAt: null }, labels: LABELS };
  let held = ["one", "two"].map((id) => ({ id, by: "bo", ...words, sentAt: "2026-12-22T22:00:00Z" }));
  const slow: Inbox = {
    list: () => held,
    listen: () => () => {},
    refresh: async () => true,
    take: async (id) => {
      held = held.filter((d) => d.id !== id);
      mock.timers.tick(900);
      return { took: "taken", words };
    },
  };
  const { door, wrote, later } = await withInbox(t, slow, {});
  assert.ok(says(await door.convert("sent:one")).startsWith(`asks: ${REPLACES}`));
  later(20);
  assert.ok(says(await door.convert("sent:two")).startsWith(`asks: ${SOON} ${REPLACES}`));
  assert.deepEqual(wrote, []);
});
