import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

import { runCli } from "../src/cli.ts";
import { APPLICATIONS, askAddress, connect, connectCommand, connectScreen, ENTRY, planFor } from "../src/connect.ts";

const NOW = new Date("2026-12-20T12:00:00.000Z");
const ORIGIN = "https://lines.example";
const temps: string[] = [];
after(() => temps.forEach((t) => rmSync(t, { recursive: true, force: true })));
const folder = () => { const t = mkdtempSync(join(tmpdir(), "lines-connect-")); temps.push(t); return t; };
const [claude, codex] = [APPLICATIONS[0]!, APPLICATIONS[1]!];
const OTHER = { type: "http", url: "https://other.example" };

/** A made-up home, with what each application would have there. */
function home({ json, toml }: { json?: unknown; toml?: string } = {}) {
  const at = folder();
  if (json !== undefined) writeFileSync(join(at, ".claude.json"), typeof json === "string" ? json : JSON.stringify(json));
  if (toml !== undefined) {
    mkdirSync(join(at, ".codex"));
    writeFileSync(join(at, ".codex", "config.toml"), toml);
  }
  return at;
}
/** Claude Code's own command, as it was seen to work on Dec 20, 2026, with 2.1.353: it refuses a name that is taken. */
const asClaude = (at: string) => (command: string, args: readonly string[]) => {
  assert.deepEqual([command, ...args.slice(0, 6)], ["claude", "mcp", "add", "--transport", "http", "--scope", "user"]);
  const file = join(at, ".claude.json");
  const was = JSON.parse(readFileSync(file, "utf8"));
  if (was.mcpServers?.[args[6]!]) return { ok: false };
  writeFileSync(file, JSON.stringify({ ...was, mcpServers: { ...was.mcpServers, [args[6]!]: { type: "http", url: args[7] } } }));
  return { ok: true };
};
const planned = (app: typeof claude, at: string) => { const p = planFor(app, at, ORIGIN); if ("why" in p) assert.fail(p.why); return p; };
const everything = (at: string) => readdirSync(at, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${join(f.parentPath, f.name)}\n${readFileSync(join(f.parentPath, f.name), "utf8")}`).sort();

test("the entry and the address are the ones the web's own page gives, and no key is in them", () => {
  const web = readFileSync(new URL("../../../apps/workbench/src/hosted/application-words.ts", import.meta.url), "utf8");
  assert.match(web, new RegExp(`"signed-in": "${ENTRY}"`));
  assert.ok(web.includes("export const signInAddress = (origin: string): string => `${origin}/eve/v1/mcp`;"));
  assert.equal(askAddress(ORIGIN), "https://lines.example/eve/v1/mcp");
  for (const app of APPLICATIONS) assert.doesNotMatch(app.change(askAddress(ORIGIN)), /key|bearer|authorization|token/i);
});

test("Codex: one block at the end, every byte before it as it was, its line ends kept, and a copy beside it", () => {
  for (const was of ["model = \"x\"\n\n[mcp_servers.other]\nurl = \"https://other.example\"\n", "model = \"x\"", "a = 1\r\n[mcp_servers.\"my lines\"]\r\nurl = \"u\"\r\n", "# [mcp_servers.lines] is only a comment here\n"]) {
    const at = home({ toml: was });
    const done = connect(planned(codex, at), at, NOW, () => assert.fail("its own command is not used"));
    if ("why" in done) assert.fail(done.why);
    const now = readFileSync(join(at, ".codex", "config.toml"), "utf8");
    assert.ok(now.startsWith(was));
    assert.match(now.slice(was.length), /^\s*\[mcp_servers\.lines\]\r?\nurl = "https:\/\/lines\.example\/eve\/v1\/mcp"\r?\n$/);
    if (was.includes("\r\n")) assert.doesNotMatch(now, /[^\r]\n/);
    assert.equal(readFileSync(done.copy!, "utf8"), was);
    assert.equal(readdirSync(join(at, ".codex")).length, 2, "the file and its copy, and nothing left over");
  }
});

test("an entry of that name is never touched, however it is written, and a file that cannot be read is left alone", () => {
  for (const toml of ["[mcp_servers.lines]\nurl = \"mine\"\n", "[ mcp_servers . \"lines\" ]\nurl = \"mine\"\n", "[mcp_servers.'lines']\n", "[mcp_servers.lines.env]\nA = \"1\"\n", "mcp_servers = { lines = { url = \"mine\" } }\n", "mcp_servers.lines.url = \"mine\"\n"]) {
    const at = home({ toml });
    const before = everything(at);
    assert.ok("why" in planFor(codex, at, ORIGIN), toml);
    assert.deepEqual(everything(at), before);
  }
  for (const json of [{ mcpServers: { lines: OTHER } }, "{ not json", { mcpServers: [] }]) assert.ok("why" in planFor(claude, home({ json }), ORIGIN));
  assert.ok("why" in planFor(codex, home(), ORIGIN), "and one that is not on this machine is not set up");
});

test("Claude Code: its own command adds it, and it is done only when the file says so, with every other entry there", () => {
  const at = home({ json: { numStartups: 3, mcpServers: { other: OTHER } } });
  const done = connect(planned(claude, at), at, NOW, asClaude(at));
  assert.ok("copy" in done);
  assert.deepEqual(JSON.parse(readFileSync(join(at, ".claude.json"), "utf8")), { numStartups: 3, mcpServers: { other: OTHER, lines: { type: "http", url: askAddress(ORIGIN) } } });
  const still = home({ json: { mcpServers: { other: OTHER } } });
  assert.ok("why" in connect(planned(claude, still), still, NOW, () => ({ ok: true })), "it said yes, and the file has no entry");
  const lost = home({ json: { mcpServers: { other: OTHER } } });
  const took = connect(planned(claude, lost), lost, NOW, () => (writeFileSync(join(lost, ".claude.json"), JSON.stringify({ mcpServers: { lines: {} } })), { ok: true }));
  assert.ok("why" in took && /before-lines-/.test(took.why), "another entry is gone, and it says where the copy is");
});

test("only what was shown is written: a file that changed since is left as it is now", () => {
  const at = home({ toml: "a = 1\n" });
  const plan = planned(codex, at);
  writeFileSync(join(at, ".codex", "config.toml"), "a = 2\n");
  assert.ok("why" in connect(plan, at, NOW, () => ({ ok: true })));
  assert.equal(readFileSync(join(at, ".codex", "config.toml"), "utf8"), "a = 2\n");
  const moved = home({ json: { numStartups: 3 } });
  const shown = planned(claude, moved);
  writeFileSync(join(moved, ".claude.json"), JSON.stringify({ numStartups: 4 }));
  assert.ok("copy" in connect(shown, moved, NOW, asClaude(moved)), "Claude Code counts its own sessions there, and that is no change of an entry");
  writeFileSync(join(moved, ".claude.json"), JSON.stringify({ mcpServers: { lines: OTHER } }));
  assert.ok("why" in connect(shown, moved, NOW, asClaude(moved)), "an entry that came since is");
});

async function lines(command: string, { answer, person = true }: { answer?: string; person?: boolean } = {}) {
  const root = folder();
  mkdirSync(join(root, "config"));
  writeFileSync(join(root, "config", "address.json"), JSON.stringify({ app: ORIGIN }));
  const said: string[] = [];
  const code = await runCli(command.split(" "), { root, env: {}, person, screen: false, say: (l) => said.push(l), ask: async (q) => (said.push(q), answer ?? null), now: () => NOW });
  return { code, said: said.join("\n") };
}

test("the person sees the file and the change first, and nothing is written without their typed yes", async () => {
  for (const how of [{ answer: "no" }, { answer: "" }, {}, { person: false, answer: "yes" }]) {
    const at = home({ toml: "a = 1\n" });
    const before = everything(at);
    const { code, said } = await lines(`connect codex --home ${at}`, how);
    assert.equal(code, 1);
    assert.ok(said.includes(join(at, ".codex", "config.toml")));
    assert.match(said, /\[mcp_servers\.lines\]\n {2}url = "https:\/\/lines\.example\/eve\/v1\/mcp"/);
    assert.match(said, /Nothing was written\./);
    assert.deepEqual(everything(at), before);
  }
  const at = home({ toml: "a = 1\n" });
  const { code, said } = await lines(`connect codex --home ${at}`, { answer: "yes" });
  assert.equal(code, 0);
  assert.match(said, /Next, sign it in: codex mcp login lines\. It opens Lines in your browser\. Press Allow there\./);
});

test("Claude Code's own command may note things of its own, so it is not said that nothing else changes", async () => {
  const { said } = await lines(`connect claude-code --home ${home({ json: {} })}`, { answer: "no" });
  assert.match(said, /with its own command, which may note things of its own there too\. No other entry changes\./);
  assert.doesNotMatch(said, /Nothing else in the file changes/);
});

test("it is not ready for a person's own settings, so with no home named it does nothing", async () => {
  const { code, said } = await lines("connect codex", { answer: "yes" });
  assert.equal(code, 1);
  assert.match(said, /not ready for your own settings yet/);
  assert.equal(typeof connectCommand, "function");
});

test("the app's screen shows the same file and change, writes the very plan it showed, once, and with no home named looks at nothing", () => {
  const root = folder();
  mkdirSync(join(root, "config"));
  writeFileSync(join(root, "config", "address.json"), JSON.stringify({ app: ORIGIN }));
  const at = home({ toml: "a = 1\n" });
  const screen = connectScreen(root, at, () => NOW, () => assert.fail("not for Codex"));
  assert.deepEqual(screen.shown().apps.map((a) => [a.id, a.state]), [["claude-code", "not here"], ["codex", "ready"]]);
  assert.match(screen.shown().apps[1]!.tried!, /0\.130, took the entry and did not sign in/);
  const wrote = screen.put!("codex");
  assert.ok("copy" in wrote);
  assert.equal(screen.shown().apps[1]!.state, "has it");
  const before = everything(at);
  assert.ok("why" in screen.put!("codex") && "why" in screen.put!("claude-code") && "why" in screen.put!("anything"));
  assert.deepEqual(everything(at), before);
  const shut = connectScreen(root, undefined, () => NOW);
  assert.equal(shut.put, undefined);
  assert.equal(shut.shown().shut, "not ready");
  assert.ok(shut.shown().apps.every((a) => a.file.startsWith("~/")), "and it names no one's folder");
  assert.ok(shut.shown().apps.every((a) => a.state === "not looked for"), "and says of none that it was found");
});
