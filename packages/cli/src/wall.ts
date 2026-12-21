// lines wall: the pit wall, on a person's own copy. Its rules come from rules/, and the asks from their own database, at DATABASE_URL: one
// small question every five seconds while it is open, and none while it is paused. It reads, and writes nothing. At a keyboard, on a
// terminal, it is drawn. Anywhere else it is the same in words, so an agent gets text and a pipe is never filled with drawing.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { lastBrief, type BriefRecord, type LastBrief, type Ticket } from "@eve-lines/lane";
import { readRuleset, type RuleState } from "@eve-lines/rules";
import { diskRepo } from "@eve-lines/rules/disk";
import { formOf } from "@eve-lines/shapes";

import type { Read, Row, Source, WallRule, Where } from "@eve-lines/watch/wall";

import { Stop, type Flags, type Io } from "./cli.ts";
import { signsOf } from "./signs.ts";

type Query = (text: string, params: readonly unknown[]) => Promise<readonly Record<string, unknown>[]>;

const TYPES = { sort: "Sort", flag: "Flag", rate: "Rate" } as const;
/** What the tower says of a rule. An accepted rule with no line of its owner's can answer no application. */
export function wallRule(r: RuleState): WallRule {
  const state = r.state === "draft" ? "draft" : r.off ? "off" : r.state === "signed" ? "signed" : "no line";
  return { id: r.id, type: TYPES[formOf(r.rule)], state, model: r.lines[0]?.model ?? null };
}

const ENDED: readonly Row["ended"][] = ["sure", "likely", "approval required", "not on", "failed", "stopped"];
/** Two asks written at once can land out of order, so each read looks back a little. One that was read before is known by its id. */
const BACK_MS = 10_000;
/** More than a screen can use. A day with more asks is counted from its newest. */
const MOST = 20_000;

/** The asks since a moment, oldest first. Where the database has no list of asks yet, none. */
export async function asksIn(query: Query, since: number): Promise<Row[]> {
  let rows: readonly Record<string, unknown>[];
  try {
    rows = await query(`select "id", "at", "way", "name", "rule", "model", "outcome", "costUsd" from "lines_asks" where "at" >= $1 order by "at" desc limit ${MOST}`, [new Date(since).toISOString()]);
  } catch (error) {
    if ((error as { code?: unknown }).code === "42P01") return [];
    throw error;
  }
  return rows
    .flatMap((r): Row[] => {
      const ended = ENDED.find((e) => e === r["outcome"]);
      const at = new Date(r["at"] as string | Date).getTime();
      if (ended === undefined || Number.isNaN(at)) return [];
      const text = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);
      return [{ id: String(r["id"]), at, from: text(r["name"]) ?? (r["way"] === "key" ? "a key" : "an application"), rule: text(r["rule"]), model: text(r["model"]), ended, costUsd: typeof r["costUsd"] === "number" ? r["costUsd"] : null }];
    })
    .reverse();
}

/** How often the last Brief is read again: it comes once a day, and a tap on a card changes nothing in it that shows here at once. */
const BRIEF_MS = 30_000;
/** The last Brief, from its own record and its own cards' tickets alone. Where the database has no Briefs yet, none. */
export async function briefIn(query: Query): Promise<LastBrief> {
  try {
    const [row] = await query(`select "body" from "lines_briefs" order by "seq" desc limit 1`, []);
    const brief = row?.["body"] as BriefRecord | undefined;
    const ids = [...new Set((brief?.cards ?? []).flatMap((c) => (c.decisionId === null ? [] : [c.decisionId])))];
    const tickets = ids.length ? await query(`select "body" from "lines_tickets" where "body" ->> 'decisionId' = any($1)`, [ids]) : [];
    return lastBrief(brief, tickets.map((t) => t["body"] as Ticket));
  } catch (error) {
    if ((error as { code?: unknown }).code === "42P01") return lastBrief(undefined, []);
    throw error;
  }
}

/** This machine's midnight, or half an hour ago where that is earlier: the screen counts the day, and draws the half hour. */
export function firstFrom(now: number): number {
  const d = new Date(now);
  return Math.min(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), now - 30 * 60_000);
}

/**
 * One connection, kept while it reads and let go soon after. The driver warns of an address with sslmode=require, on the screen, so the
 * address says what it means by that: the certificate is checked.
 */
async function ownDatabase(url: string): Promise<{ query: Query; end: () => Promise<void> }> {
  const { default: pg } = await import("pg");
  const plain = /[?&]uselibpqcompat=/.test(url) ? url : url.replace(/([?&]sslmode=)(prefer|require|verify-ca)(?=&|#|$)/, "$1verify-full");
  const pool = new pg.Pool({ connectionString: plain, max: 1, idleTimeoutMillis: 15_000, connectionTimeoutMillis: 10_000, allowExitOnIdle: true });
  // A connection the database dropped is made again at the next read. Unheard, it would end the app.
  pool.on("error", () => {});
  return { query: async (text, params) => (await pool.query(text, params as unknown[])).rows as Record<string, unknown>[], end: () => pool.end().catch(() => {}) };
}

export function ownSource(io: Pick<Io, "root" | "now">, query: Query | null): Source {
  const signs = signsOf(io);
  let briefAt = -Infinity;
  return async (after): Promise<Read> => {
    const { files, at } = await diskRepo(io.root).read();
    const set = await readRuleset(files);
    const now = io.now().getTime();
    const again = query !== null && now - briefAt >= BRIEF_MS;
    const brief = again ? await briefIn(query) : undefined;
    if (again) briefAt = now;
    return { ...(brief ? { brief } : {}), rules: set.rules.map(wallRule), signs: signs(set.rules, at), rows: query === null ? [] : await asksIn(query, after === null ? firstFrom(now) : after - BACK_MS) };
  };
}

/** The page where this copy's owner gives a yes, as config/address.json names it. Only an https address is ever opened, or one on this very machine, with no name or password in it: the sign-in for agents holds the same line. */
export function pageOf(root: string): URL | null {
  try {
    const { app } = JSON.parse(readFileSync(join(root, "config", "address.json"), "utf8")) as { app?: unknown };
    const url = new URL(String(app));
    const here = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    return (url.protocol === "https:" || here) && url.username === "" && url.password === "" ? url : null;
  } catch {
    return null;
  }
}
/** A rule at its sign box. The address carries the rule's name and nothing else. */
export const signAddress = (page: URL, rule: string): string => new URL(`/admin.html?sign=${encodeURIComponent(rule)}`, page).href;

/** Opens a page in the person's own browser, with no shell between, so nothing in an address is ever run. True when the system took it. */
export function openPage(address: string, platform: string = process.platform, start: typeof spawn = spawn): boolean {
  const [command, args] = platform === "win32" ? ["rundll32.exe", ["url.dll,FileProtocolHandler", address]] : platform === "darwin" ? ["open", [address]] : ["xdg-open", [address]];
  try {
    const opened = start(command as string, args as string[], { stdio: "ignore", detached: true, shell: false });
    opened.on("error", () => {});
    opened.unref();
    return opened.pid !== undefined;
  } catch {
    return false;
  }
}

export async function wall(io: Io, flags: Flags, rest: readonly string[]): Promise<number> {
  if (rest.length > 0) throw new Stop("lines wall takes no rule: it shows them all.");
  const look = (["paper", "night"] as const).find((l) => l === flags.look);
  if (flags.look !== undefined && look === undefined) throw new Stop("--look is paper, or night.");
  const shows = io.person && io.screen;
  const { drawWall, madeUpConnect, madeUpSource, withWaits } = await import("@eve-lines/watch/wall");
  const madeUp = flags["made-up"] === true;
  const url = madeUp ? undefined : io.env.DATABASE_URL;
  const db = url ? await ownDatabase(url) : null;
  const page = madeUp ? null : pageOf(io.root);
  const own = ownSource(io, db?.query ?? null);
  const now = () => io.now().getTime();
  // With no database named, a Lines on the web may be read once its person allows it. With one, the asks are read from there.
  /** The screen is left. */
  const left = new AbortController();
  const web = madeUp || url || page === null ? null : await (async () => {
    const { Hosted, hostedWall, untilLeft } = await import("./hosted.ts");
    try {
      return hostedWall(new Hosted(page.origin, { fetch: untilLeft(fetch, left.signal), now, open: (address) => openPage(address), env: io.env }), own, now, firstFrom);
    } catch {
      return null;
    }
  })();
  const unread = !madeUp && !url && !web?.remote.connected();
  const source = madeUp ? madeUpSource(now) : (web?.source ?? own);
  try {
    if (!shows) {
      let read: Read;
      try {
        read = await source(null);
      } catch (error) {
        // Its name alone: a message can hold the address, and the address holds a password.
        if (db === null) throw error instanceof Error && error.name === "HostedError" ? new Stop(error.message) : error;
        throw new Stop(`The database at DATABASE_URL could not be read (${error instanceof Error ? error.name : "unknown"}).`);
      }
      const drawn = drawWall({ rules: withWaits(read.rules, read.signs ?? []), asks: read.rows.map((row) => ({ ...row, seen: row.at })) }, now(), { columns: 100, rows: 32, look: "paper", still: true, madeUp, unread, live: false, keys: [] });
      for (const line of drawn.text()) io.say(line);
      return 0;
    }
    const { watchWall } = await import("@eve-lines/watch/wall-app");
    const where: Where = madeUp ? { kind: "made-up" } : page ? { kind: "page", host: page.host, then: "A yes on the web goes to your repo on GitHub. Bring it here with git pull, and this screen shows it." } : { kind: "none" };
    const { connectScreen } = await import("./connect.ts");
    return await watchWall({ connect: madeUp ? { shown: madeUpConnect } : connectScreen(io.root, flags.home, io.now), sign: { where, open: page ? (rule) => openPage(signAddress(page, rule)) : undefined }, source, remote: web?.remote, madeUp, look, still: flags.still, unread, ...(madeUp ? { everyMs: 500 } : {}) }, io.env);
  } finally {
    left.abort();
    await db?.end();
  }
}
