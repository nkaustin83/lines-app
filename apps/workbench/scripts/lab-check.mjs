// pnpm lab:check: the lab starts both parts and stops both. It runs scripts/lab.mjs with no browser, waits for the page,
// and for the drafting agent when a key is there, asks each if it answers, then stops the lab as Ctrl+C does and checks
// that nothing answers on either port. It makes no model call: eve's health route is public and runs no model.
import { fork } from "node:child_process";
import { connect } from "node:net";
import { fileURLToPath } from "node:url";

const LAB = fileURLToPath(new URL("./lab.mjs", import.meta.url));
const answers = (port, host) =>
  new Promise((done) => {
    const s = connect({ port, host });
    s.setTimeout(500);
    s.once("connect", () => (s.destroy(), done(true)));
    s.once("timeout", () => (s.destroy(), done(false)));
    s.once("error", () => done(false));
  });
const up = async (port) => (await answers(port, "127.0.0.1")) || (await answers(port, "::1"));
const fail = (why) => {
  console.log(`FAIL ${why}`);
  process.exitCode = 1;
};

const lab = fork(LAB, [], { env: { ...process.env, LINES_LAB_NO_BROWSER: "1" }, stdio: ["ignore", "pipe", "pipe", "ipc"] });
let out = "";
lab.stdout.on("data", (c) => (out += c));
lab.stderr.on("data", (c) => (out += c));
const waitFor = (re, ms) =>
  new Promise((done) => {
    const t0 = Date.now();
    const tick = () => (re.test(out) ? done(true) : Date.now() - t0 > ms ? done(false) : setTimeout(tick, 200));
    tick();
  });
const exited = new Promise((done) => lab.once("exit", (code) => done(code)));

const ready = await waitFor(/lab: The page is ready/, 60_000);
if (!ready) fail("the page did not say it was ready within a minute.");
const withKey = /Found a key/.test(out);
if (withKey && !/The drafting agent is ready/.test(out)) fail("a key is there, but the drafting agent did not say it was ready.");
if (!withKey && !/The drafting agent is off: no key/.test(out)) fail("with no key, the lab did not say the agent is off.");
if (ready) {
  const page = await fetch("http://localhost:4327/").then((r) => r.status, () => 0);
  if (page !== 200) fail(`the page answered ${page}, not 200.`);
  if (withKey) {
    const health = await fetch("http://127.0.0.1:4328/eve/v1/health").then((r) => r.json(), () => null);
    if (health?.status !== "ready") fail("the drafting agent's health route did not say ready.");
    const through = await fetch("http://localhost:4327/eve/v1/health").then((r) => r.json(), () => null);
    if (through?.status !== "ready") fail("the page's dev server did not reach the drafting agent.");
  } else if (await up(4328)) fail("with no key, something answers on the agent's port.");
}

lab.send("stop");
const code = await Promise.race([exited, new Promise((d) => setTimeout(() => d("timeout"), 20_000))]);
if (code === "timeout") fail("the lab did not stop within 20 seconds.");
await new Promise((d) => setTimeout(d, 500));
if (await up(4327)) fail("the page still answers after the lab stopped.");
if (await up(4328)) fail("the drafting agent still answers after the lab stopped.");
if (!/Stopped the page and the drafting agent/.test(out)) fail("the lab did not say it stopped both.");
if (/vck_[A-Za-z0-9]/.test(out)) fail("the lab's output holds something shaped like a key.");

if (process.exitCode) console.log(`The lab's own lines:\n${out}`);
else console.log(`The lab started the page${withKey ? " and the drafting agent" : ", with the agent off for want of a key,"} and stopped ${withKey ? "both" : "it"}: nothing answers on 4327 or 4328.`);
