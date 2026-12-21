// lines connect: puts one entry, named lines, into an application's own settings, so it can ask this Lines' signed rules. It shows the file
// and the very change first, and writes only when the person says so. It never touches an entry that is there, keeps a copy of the file as it
// was, and holds no key: the application signs in by itself after, in the person's browser. A key is made on the web, in Settings,
// Integrations, and never here. The address and the entry are the ones the web's own page gives, held the same by a test.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { Stop, type Flags, type Io } from "./cli.ts";
import type { ConnectApp, ConnectShown, Wrote } from "@eve-lines/watch/wall";

import { pageOf } from "./wall.ts";

export const ENTRY = "lines";
export const askAddress = (origin: string): string => `${origin}/eve/v1/mcp`;

type Run = (command: string, args: readonly string[], env: Readonly<Record<string, string>>) => { readonly ok: boolean };

export interface Application {
  readonly id: "claude-code" | "codex";
  readonly name: string;
  /** Its settings file, from the person's home folder. */
  readonly file: (home: string) => string;
  /** Whether this application is on the machine: its own settings are there. */
  readonly here: (home: string) => boolean;
  /** The names of the entries it has, or null where its file is not one we can read, and then nothing is written. */
  readonly has: (text: string) => readonly string[] | null;
  /** What is added, as the person reads it in that file. */
  readonly change: (address: string) => string;
  /** Adds it. Where the application has a command of its own for that, that is what adds it. */
  readonly add: (home: string, address: string, run: Run) => boolean;
  /** What else may change in that file, said before the person says yes. */
  readonly besides: string;
  /** What the person does next, to sign in, and what takes the entry out again. */
  readonly next: string;
  readonly takeOut: string;
  /** What was seen of its sign-in, where that is not all well. */
  readonly tried: string | null;
}

const read = (file: string): string | null => {
  try {
    return readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
};
/** Writes beside it and moves it over, so a stop in the middle leaves the file whole, as it was. It keeps who may read it. */
function replace(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true });
  const mode = existsSync(file) ? statSync(file).mode & 0o777 : 0o600;
  writeFileSync(`${file}.lines-new`, text, { mode });
  renameSync(`${file}.lines-new`, file);
}

export const APPLICATIONS: readonly Application[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    file: (home) => join(home, ".claude.json"),
    here: (home) => existsSync(join(home, ".claude.json")) || existsSync(join(home, ".claude")),
    has: (text) => {
      try {
        const servers = (JSON.parse(text) as { mcpServers?: unknown } | null)?.mcpServers ?? {};
        return typeof servers === "object" && !Array.isArray(servers) ? Object.keys(servers as object) : null;
      } catch {
        return null;
      }
    },
    change: (address) => `under "mcpServers":\n"${ENTRY}": { "type": "http", "url": "${address}" }`,
    // Every session of it that runs writes this file, so only its own command may change it.
    add: (home, address, run) => run("claude", ["mcp", "add", "--transport", "http", "--scope", "user", ENTRY, address], { HOME: home, USERPROFILE: home }).ok,
    besides: "Claude Code adds it with its own command, which may note things of its own there too. No other entry changes.",
    next: `claude mcp login ${ENTRY}`,
    takeOut: `claude mcp remove ${ENTRY} --scope user`,
    tried: null,
  },
  {
    id: "codex",
    name: "Codex",
    file: (home) => join(home, ".codex", "config.toml"),
    here: (home) => existsSync(join(home, ".codex")),
    has: (text) => {
      // Enough of TOML to find a server's name however it is written: as a table, quoted, or with spaces. A list written in one line, or by a
      // dotted key, is not read, and then nothing is written.
      if (/^\s*(mcp_servers\s*=|mcp_servers\s*\.|"mcp_servers")/m.test(text)) return null;
      return [...text.matchAll(/^\s*\[\s*mcp_servers\s*\.\s*(?:"([^"\n]+)"|'([^'\n]+)'|([\w-]+))/gm)].map((m) => (m[1] ?? m[2] ?? m[3])!);
    },
    change: (address) => `[mcp_servers.${ENTRY}]\nurl = "${address}"`,
    // Its own command replaces an entry of the same name without a word, so the block is put at the end, and nothing else is touched.
    add: (home, address) => {
      const file = join(home, ".codex", "config.toml");
      const was = read(file) ?? "";
      const eol = was.includes("\r\n") ? "\r\n" : "\n";
      const block = `[mcp_servers.${ENTRY}]${eol}url = "${address}"${eol}`;
      replace(file, was === "" ? block : `${was}${was.endsWith("\n") ? "" : eol}${eol}${block}`);
      return true;
    },
    besides: "Nothing else in the file changes.",
    next: `codex mcp login ${ENTRY}`,
    takeOut: `codex mcp remove ${ENTRY}`,
    tried: "Signing in was seen to work on Codex 0.178. One from May, 0.130, took the entry and did not sign in: update it first.",
  },
];

export type Plan = { readonly app: Application; readonly file: string; readonly was: string | null; readonly address: string; readonly change: string } | { readonly why: string };

/** What would be written, with nothing written yet. */
export function planFor(app: Application, home: string, origin: string): Plan {
  if (!app.here(home)) return { why: `${app.name} was not found on this machine.` };
  const file = app.file(home);
  const was = read(file);
  const names = was === null ? [] : app.has(was);
  if (names === null) return { why: `${file} is written in a way this does not read, so nothing was changed. Connect it by hand: Settings, Integrations, on the web.` };
  if (names.includes(ENTRY)) return { why: `${app.name} has an entry named ${ENTRY} already, and it was not touched.` };
  return { app, file, was, address: askAddress(origin), change: app.change(askAddress(origin)) };
}

/** A copy of the file as it was, beside it, under a name that is free. None where there was no file. */
function keepCopy(file: string, was: string | null, now: Date): string | null {
  if (was === null) return null;
  const stamp = now.toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
  for (let n = 1; ; n++) {
    const copy = `${file}.before-lines-${stamp}${n === 1 ? "" : `-${n}`}`;
    if (existsSync(copy)) continue;
    copyFileSync(file, copy);
    return copy;
  }
}

/** Adds the entry, and looks at the file after: it says done only where the entry is there, with every other one still beside it. */
export function connect(plan: Exclude<Plan, { why: string }>, home: string, now: Date, run: Run): { readonly copy: string | null } | { readonly why: string } {
  const { app, file, was, address } = plan;
  const before = read(file);
  // Only what was shown is written. Claude Code's file moves by itself, so there its entries are what must not have changed.
  const names = (text: string | null) => (text === null ? [] : app.has(text));
  if (app.id === "claude-code" ? JSON.stringify(names(before)) !== JSON.stringify(names(was)) : before !== was) return { why: `${file} changed since it was read, so nothing was written. Try again.` };
  const copy = keepCopy(file, before, now);
  const added = app.add(home, address, run);
  const after = names(read(file)) ?? [];
  if (!added || !after.includes(ENTRY) || !(names(before) ?? []).every((n) => after.includes(n))) return { why: `${app.name} did not take the entry.${copy ? ` Its file as it was: ${copy}` : ""}` };
  return { copy };
}

/** Only plain words and an address made of a host's own letters ever reach the shell that Windows needs to start a .cmd. */
const PLAIN = /^[\w./:@-]+$/;
const runIt: Run = (command, args, env) => {
  if (![command, ...args].every((a) => PLAIN.test(a))) return { ok: false };
  // The home it is told is the one that counts, so a setting that names another is not passed on.
  const { CLAUDE_CONFIG_DIR: _claude, CODEX_HOME: _codex, ...rest } = process.env;
  const how = { env: { ...rest, ...env }, stdio: "ignore", timeout: 30_000 } as const;
  const ran = process.platform === "win32" ? spawnSync([command, ...args].join(" "), { ...how, shell: true }) : spawnSync(command, [...args], how);
  return { ok: ran.status === 0 };
};

export async function connectCommand(io: Io, flags: Flags, rest: readonly string[], run: Run = runIt): Promise<number> {
  // Until Nate has looked at it, it is tried on a made-up home folder alone.
  const home = flags.home;
  if (home === undefined) throw new Stop("lines connect is not ready for your own settings yet. Connect an application on the web: Settings, Integrations.");
  if (!existsSync(home)) throw new Stop(`There is no folder ${home}.`);
  const page = pageOf(io.root);
  if (page === null) throw new Stop("config/address.json names no page of yours, so there is no Lines to connect to.");
  const found = APPLICATIONS.filter((a) => a.here(home));
  if (rest.length === 0) {
    for (const a of APPLICATIONS) io.say(`  ${a.id.padEnd(12)} ${found.includes(a) ? `${a.name}, found` : `${a.name}, not found`}`);
    io.say("Say which: lines connect <application>.");
    return 0;
  }
  const app = APPLICATIONS.find((a) => a.id === rest[0]);
  if (app === undefined || rest.length > 1) throw new Stop(`Say one of: ${APPLICATIONS.map((a) => a.id).join(", ")}.`);
  const plan = planFor(app, home, page.origin);
  if ("why" in plan) throw new Stop(plan.why);
  io.say(`This lets ${app.name} ask your signed rules at ${page.host}. It adds one entry to ${plan.file}${plan.was === null ? ", which is not there yet" : ""}:`);
  for (const line of plan.change.split("\n")) io.say(`  ${line}`);
  if (app.tried) io.say(app.tried);
  io.say(`It holds no key. ${app.besides}${plan.was === null ? "" : " A copy of the file as it is now is kept beside it."}`);
  if (!io.person) throw new Stop("Only a person may say yes to this, in a terminal of their own. Nothing was written.");
  if ((await io.ask("Type yes to write it:"))?.trim().toLowerCase() !== "yes") throw new Stop("Nothing was written.");
  const done = connect(plan, home, io.now(), run);
  if ("why" in done) throw new Stop(done.why);
  io.say(`${app.name} has the entry now.${done.copy ? ` The file as it was: ${done.copy}` : ""}`);
  io.say(`Next, sign it in: ${app.next}. It opens Lines in your browser. Press Allow there. To take the entry out again: ${app.takeOut}`);
  return 0;
}

/** What the terminal app's Connect screen shows, and what its second press does. With no home named it shows nothing of the person's settings. */
export function connectScreen(root: string, home: string | undefined, now: () => Date, run: Run = runIt): { readonly shown: () => ConnectShown; readonly put?: (app: string) => Wrote } {
  const page = pageOf(root);
  const seen = new Map<string, Exclude<Plan, { why: string }>>();
  const shown = (): ConnectShown => ({
    host: page?.host ?? null,
    shut: home === undefined ? "not ready" : null,
    apps: APPLICATIONS.map((app): ConnectApp => {
      const about = { id: app.id, name: app.name, besides: `${app.besides} A copy of the file is kept beside it.`, tried: app.tried, next: app.next, takeOut: app.takeOut, change: page ? app.change(askAddress(page.origin)) : "" };
      if (home === undefined) return { ...about, state: "not looked for", file: app.file("~").replaceAll("\\", "/") };
      const file = app.file(home);
      if (!app.here(home)) return { ...about, state: "not here", file };
      const was = read(file);
      const names = was === null ? [] : app.has(was);
      if (names === null) return { ...about, state: "not readable", file };
      if (names.includes(ENTRY)) return { ...about, state: "has it", file };
      // The very plan that is on the screen is the one that is written.
      if (page) seen.set(app.id, { app, file, was, address: askAddress(page.origin), change: about.change });
      return { ...about, state: "ready", file };
    }),
  });
  if (home === undefined) return { shown };
  return {
    shown,
    put: (id) => {
      const plan = seen.get(id);
      if (plan === undefined) return { app: id, why: "Nothing was written." };
      try {
        return { app: id, ...connect(plan, home, now(), run) };
      } catch (error) {
        return { app: id, why: `It could not be written (${error instanceof Error ? ((error as NodeJS.ErrnoException).code ?? error.name) : "unknown"}). Nothing else was tried.` };
      }
    },
  };
}
