// pnpm lab: the Lines and Workbench lab, on this machine only. Nate's pick, Dec 9: "Local only, one start command".
// It starts the page and the drafting agent together in one window, prints the page's address, and opens it in the
// browser. Ctrl+C stops both. With no key in apps/workbench/.env.local, the page still starts and the agent stays off.
// It reads the key file only to see whether a key is there, and never prints it. No package of its own: plain Node.
import { execFile, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { connect } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const APP = fileURLToPath(new URL("..", import.meta.url));
const PAGE_PORT = 4327;
const AGENT_PORT = 4328;
const ADDRESS = `http://localhost:${PAGE_PORT}`;
const KEY_FILE = join(APP, ".env.local");
const KEY_NAME = "AI_GATEWAY_API_KEY";
// For the lab's own check, scripts/lab-check.mjs: no browser, and a way to stop it as Ctrl+C does.
const NO_BROWSER = process.env.LINES_LAB_NO_BROWSER === "1";

const say = (words) => console.log(`lab: ${words}`);
const require = createRequire(join(APP, "package.json"));
const binOf = (pkg) => {
  const json = require.resolve(`${pkg}/package.json`);
  const bin = JSON.parse(readFileSync(json, "utf8")).bin;
  return join(dirname(json), typeof bin === "string" ? bin : bin[pkg]);
};

// Node. The repo asks for 26. The lab runs on 24 too, so it says so once and goes on.
const major = Number(process.versions.node.split(".")[0]);
if (major < 26) say(`This repo asks for Node 26, and this is Node ${process.versions.node}. That is a warning only: the lab runs on it.`);

// Is a port in use? Something answering on it, at either local address, means it is taken.
const answers = (port, host) =>
  new Promise((done) => {
    const s = connect({ port, host });
    s.setTimeout(500);
    s.once("connect", () => (s.destroy(), done(true)));
    s.once("timeout", () => (s.destroy(), done(false)));
    s.once("error", () => done(false));
  });
const taken = async (port) => (await answers(port, "127.0.0.1")) || (await answers(port, "::1"));

// Is a key there? Only whether the line has a value. The value is never kept or printed.
const hasKey = () => {
  if (!existsSync(KEY_FILE)) return false;
  return readFileSync(KEY_FILE, "utf8")
    .split(/\r?\n/)
    .some((line) => {
      const m = line.match(new RegExp(`^\\s*${KEY_NAME}\\s*=\\s*(.*)$`));
      return m !== null && m[1].replace(/^["']|["']$/g, "").trim() !== "";
    });
};

const children = new Map();
let stopping = false;

// Stops everything the lab started, and the processes they started in turn.
const killTree = (child) =>
  new Promise((done) => {
    if (child.exitCode !== null || child.signalCode !== null) return done();
    child.once("exit", () => done());
    if (process.platform === "win32") execFile("taskkill", ["/pid", String(child.pid), "/T", "/F"], () => undefined);
    else child.kill("SIGTERM");
  });
const stop = async (why, code = 0) => {
  if (stopping) return;
  stopping = true;
  say(why);
  await Promise.all([...children.values()].map(killTree));
  say("Stopped the page and the drafting agent. Nothing of the lab is still running.");
  process.exit(code);
};
process.on("SIGINT", () => void stop("Ctrl+C: stopping the page and the drafting agent."));
process.on("SIGTERM", () => void stop("Asked to stop: stopping the page and the drafting agent."));
process.on("message", (m) => {
  if (m === "stop") void stop("The lab's check asked it to stop, as Ctrl+C does.");
});

// Starts one part, shows its own lines under its name, and tells when it is ready.
const start = (name, args, ready, env) =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd: APP, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    children.set(name, child);
    let isReady = false;
    const read = (chunk) => {
      for (const raw of String(chunk).split(/\r?\n/)) {
        // eslint-disable-next-line no-control-regex
        const line = raw.replace(/\x1b\[[0-9;]*m/g, "").trimEnd();
        if (!line.trim()) continue;
        console.log(`  ${name}: ${line}`);
        if (!isReady && ready.test(line)) {
          isReady = true;
          resolve(true);
        }
      }
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.once("exit", (code) => {
      children.delete(name);
      if (!isReady) resolve(false);
      // Ctrl+C in a window reaches the page and the agent as well as the lab, and either may end first. So wait a moment
      // before saying a part stopped by itself: by then the lab knows whether it is stopping.
      setTimeout(() => {
        if (stopping) return;
        if (name === "page") void stop(`The page stopped by itself, with code ${code}. Stopping the drafting agent too.`, 1);
        else say(`The drafting agent stopped by itself, with code ${code}. The page keeps running, and the dock says the agent cannot be reached.`);
      }, 500);
    });
  });

const open = (url) => {
  if (NO_BROWSER) return say(`Not opening a browser, as the lab's check asked. The page is at ${url}`);
  const [cmd, args] = process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  execFile(cmd, args, (e) => {
    if (e) say(`Could not open the browser. Open ${url} yourself.`);
  });
};

say("Starting the Lines and Workbench lab, on this machine only.");

const busy = [];
if (await taken(PAGE_PORT)) busy.push(`Port ${PAGE_PORT}, the page's, is taken. Close the other window running the workbench page, pnpm lab or pnpm dev, then run pnpm lab again.`);
const key = hasKey();
if (key && (await taken(AGENT_PORT))) busy.push(`Port ${AGENT_PORT}, the drafting agent's, is taken. Close the other window running the agent, pnpm lab or pnpm agent, then run pnpm lab again.`);
if (busy.length) {
  for (const b of busy) say(b);
  say("Started nothing.");
  process.exit(1);
}

if (key) say(`Found a key in apps/workbench/.env.local. The drafting agent will start on port ${AGENT_PORT}. The key is not shown.`);
else say(`The drafting agent is off: no key is in apps/workbench/.env.local. Put ${KEY_NAME}=... there to turn it on. The page starts without it.`);

say(`Starting the page on port ${PAGE_PORT}.`);
const page = start("page", [binOf("vite"), "--port", String(PAGE_PORT), "--strictPort"], /Local:\s+http/);
const agent = key ? start("agent", [binOf("eve"), "dev", "--port", String(AGENT_PORT), "--no-default-extensions", "--no-ui"], /\[DEV\] ready at/, { EVE_TELEMETRY_DISABLED: "1" }) : Promise.resolve(false);
if (key) say(`Starting the drafting agent on port ${AGENT_PORT}.`);

const [pageUp, agentUp] = await Promise.all([page, agent]);
if (!pageUp) await stop("The page did not start. Its lines are above.", 1);
if (key) say(agentUp ? "The drafting agent is ready. Ask the dock for a rule." : "The drafting agent did not start. Its lines are above. The page runs without it.");
say(`The page is ready: ${ADDRESS}`);
say(`Parts to look at, before the workbench uses them: ${ADDRESS}/lab.html?layout=canvas`);
open(ADDRESS);
say("Press Ctrl+C to stop the page and the drafting agent.");
