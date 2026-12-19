// The undo guard, as the Brief acts on it.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import "./agent-imports.ts";
import { band, TicketStore, type Line, type Store, type Ticket } from "@eve-lines/lane";

import { asActed, shutFor, shutRules, UNDO_GUARD_BUILT } from "../agent/lib/act.ts";
import { jobs } from "../agent/lib/jobs.ts";

const { AGENT_AUTHENTICATOR } = await import("../agent/lib/mcp.ts");
const { useKeep } = await import("../agent/lib/store.ts");
const { FileTries } = await import("../agent/lib/tries.ts");

test("the undo guard shuts a rule's file line at 3 undos in the app's last 20: the pick is marked likely, and nothing files", () => {
  assert.equal(UNDO_GUARD_BUILT, true);
  const type = jobs.find((job) => job.id === "type")!;
  const line = { job: "type", model: "typesafe-ai/jev-1.14.0", file: 0.91, call: 0.5, zeroDataRetention: true, signedBy: "made-up-person", signedAt: "2026-12-09T00:00:00.000Z" } as unknown as Line;
  const reading = { pick: "bug", probability: 0.99, modelId: "typesafe-ai/jev-1.14.0" } as Parameters<typeof band>[0];
  const filings = (undone: number, by = "lines:morning-brief") => Array.from({ length: 20 }, (_, i) => ({ rule: "type", state: i < undone ? "undone" : "applied", appliedBy: by, appliedAt: new Date(Date.UTC(2026, 11, 10, 0, i)).toISOString() })) as unknown as Ticket[];
  const acted = (tickets: Ticket[]) => asActed(line, shutRules(tickets));

  assert.equal(band(reading, type, acted([])).band, "sure", "a signed file line files");
  assert.equal(band(reading, type, acted(filings(2))).band, "sure", "2 undos leave it open");
  assert.equal(band(reading, type, acted(filings(3))).band, "likely", "3 undos shut it");
  const reopened = (at: string) => asActed(line, shutRules(filings(3), { type: at })).file;
  assert.equal(reopened("2026-12-11T00:00:00.000Z"), 0.91, "Nate's reopen starts the count again");
  assert.equal(reopened("2026-12-09T00:00:00.000Z"), null, "one from before the undos does not");
  assert.equal(acted(filings(3)).call, 0.5, "the call line stands");
  assert.equal(acted(filings(3, "slack:T:U")).file, 0.91, "a person's own yes, taken back, never counts");
  assert.equal(asActed({ ...line, job: "priority" }, shutRules(filings(3))).file, 0.91, "another rule's line stands");
});

/** Filings of one rule by Lines itself, a minute apart, oldest first: u was undone, a was not. */
const history = (rule: string, story: string, from = 0): Ticket[] => [...story].map((is, i) => {
  const at = new Date(Date.UTC(2026, 11, 10, 0, from + i)).toISOString();
  const id = (from + i).toString(16).padStart(4, "0") + Buffer.from(rule).toString("hex").padStart(20, "0").slice(-20);
  return { id: `tkt_${id}`, decisionId: `dec_${id}`, rule, subject: "made-up/sandbox#1", pick: "bug", rank: 0, probability: 0.97, confidence: null, band: "sure", floor: false, undo: true, outsideEffect: false, modelId: "m/1", createdAt: at, state: is === "u" ? "undone" : "applied", appliedBy: "lines:morning-brief", appliedAt: at, ...(is === "u" ? { undoneBy: "slack:T0MADEUP:U0MADEUP", undoneAt: at } : {}) };
});

/** A store that fails whoever reads every ticket, and says which rules' filings were read, and since when. */
function oneRuleAtATime(store: Store, read: [string, string | undefined][]): Store {
  return new Proxy(store, {
    get(of, key) {
      if (key === "list") return () => assert.fail("every ticket was read");
      const value = Reflect.get(of, key) as unknown;
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        if (key === "lastFilings") read.push([args[0] as string, (args[1] as { since?: string } | undefined)?.since]);
        return (value as (...a: unknown[]) => unknown).apply(of, args);
      };
    },
  });
}

test("one rule's own filings say whether its file line is shut, as every ticket does, with the owner's reopen of that rule", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "lines-guard-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const store = new TicketStore(dir);
  store.put(...history("type", `uuu${"a".repeat(17)}`), ...history("priority", `uuu${"a".repeat(18)}`), ...history("area", "uuaau"));
  const late = "2026-12-10T00:01:00.000Z";
  const reopens: Record<string, string>[] = [{}, { area: late }, { type: late, area: "2026-12-09T00:00:00.000Z" }];
  for (const reopened of reopens) {
    const every = shutRules(store.list(), reopened);
    for (const rule of ["type", "priority", "area", "has-proof"]) assert.deepEqual([...(await shutFor(rule, oneRuleAtATime(store, []), reopened))], every.has(rule) ? [rule] : [], `${rule} ${JSON.stringify(reopened)}`);
  }
  assert.deepEqual([...shutRules(store.list(), {})], ["area", "type"], "priority's three undos are older than its last 20");
  const read: [string, string | undefined][] = [];
  await shutFor("area", oneRuleAtATime(store, read), { area: late, type: "2026-12-09T00:00:00.000Z" });
  assert.deepEqual(read, [["area", late]], "one rule's filings, since its own reopen");
});

test("the ask tool reads one rule's last filings and never every ticket, and a file line the guard shut answers likely", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "lines-guard-"));
  const before = { model: process.env.LINES_DECISION_MODEL, vercel: process.env.VERCEL_ENV };
  t.after(() => {
    rmSync(dir, { recursive: true, force: true });
    for (const [name, was] of [["LINES_DECISION_MODEL", before.model], ["VERCEL_ENV", before.vercel]] as const) if (was === undefined) delete process.env[name]; else process.env[name] = was;
  });
  process.env.LINES_DECISION_MODEL = "mock";
  delete process.env.VERCEL_ENV;
  const store = new TicketStore(dir);
  const read: [string, string | undefined][] = [];
  useKeep({ store: oneRuleAtATime(store, read), tries: new FileTries(dir) });
  const { default: ask } = (await import("../agent/tools/ask.ts")) as unknown as { default: { execute(input: unknown, ctx: unknown): Promise<{ band?: string; pick?: string }> } };
  const answer = async () => {
    const { pick, band: how } = await ask.execute({ rule: "type", title: "eve dev crash on start", body: "" }, { session: { auth: { current: { authenticator: AGENT_AUTHENTICATOR, principalId: "u1", attributes: { way: "signed-in", id: "c" } } } } });
    return [pick, how];
  };
  store.put(...history("type", "uua"), ...history("area", "uuu"));
  assert.deepEqual(await answer(), ["bug", "sure"], "two undos of its own, and three of another rule's");
  store.put(...history("type", "u", 10));
  assert.deepEqual(await answer(), ["bug", "likely"], "a third shuts it");
  store.put(...history("type", "a".repeat(20), 20));
  assert.deepEqual(await answer(), ["bug", "sure"], "20 filings later, those three no longer count");
  assert.deepEqual(read.map(([rule]) => rule), ["type", "type", "type"]);
});
