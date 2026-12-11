// Setting up a copy on its owner's own accounts: their Slack, their repo, their database, and their sign-in. Each part is a
// lane's own module, in the package it sets up. With --dry-run it says each step, asks nothing, and does nothing.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { readRuleset } from "@eve-lines/rules";
import { diskRepo } from "@eve-lines/rules/disk";

import { Stop, type Flags, type Io } from "./cli.ts";

type Outcome = { readonly ok: true; readonly saved: readonly string[] } | { readonly ok: false; readonly why: string; readonly saved?: readonly string[] };
/** agents/brief/scripts/slack-setup.mjs, the runs lane's. */
interface SlackModule {
  addressOf(text: string): string | null;
  createLink(address: string): string;
  setupSlack(how: { address: string; ask: Io["ask"]; say: Io["say"]; cwd: string; send?: typeof fetch }): Promise<Outcome>;
  saveVariable(name: string, value: string, how: { secret: boolean; cwd: string }): Promise<{ ok: true } | { ok: false; why: string }>;
}
/** apps/workbench/server/setup/setup.ts, the workbench lane's. It opens a page on this machine that makes a GitHub App. */
interface SignInModule {
  setUpSignIn(how: { address: string; owner: string; say: Io["say"]; open(url: string): void; run: unknown }): Promise<{ made: { slug: string; installUrl: string }; wrote: string[] }>;
  runCommand: unknown;
}

const SLACK = "agents/brief/scripts/slack-setup.mjs";
const SIGN_IN = "apps/workbench/server/setup/setup.ts";

async function load<T>(io: Io, file: string): Promise<T | null> {
  const path = join(io.root, file);
  return existsSync(path) ? ((await import(pathToFileURL(path).href)) as T) : null;
}

const done = (io: Io, what: string, result: Outcome) => {
  if (result.ok) return true;
  io.say(`${what} is not set up: ${result.why}`);
  if (result.saved?.length) io.say(`Saved before it stopped: ${result.saved.join(", ")}.`);
  return false;
};

/** Opens a page in the owner's browser. The page is said too, so nothing is lost where none opens. */
function openPage(io: Io, url: string): void {
  io.say(`Opening ${url}`);
  const [command, args] = process.platform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  spawn(command as string, args as string[], { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}

async function signingIn(io: Io, module: SignInModule, address: string, owner: string, cwd: string): Promise<Outcome> {
  // The keys go to the Vercel project this folder is linked to.
  const before = process.cwd();
  process.chdir(cwd);
  try {
    const { made, wrote } = await module.setUpSignIn({ address, owner, say: io.say, open: (url) => openPage(io, url), run: module.runCommand });
    io.say(`Saved in Vercel, for Production: ${wrote.join(", ")}.`);
    io.say(`Last, let it into the repo your rules are in: ${made.installUrl}`);
    return { ok: true, saved: wrote };
  } catch (error) {
    // The one error it throws on purpose, whose words are safe to show. Any other may hold a key.
    if (!(error instanceof Error) || error.name !== "SetUpError") return { ok: false, why: "something went wrong. Nothing about it is shown, since it may hold a key." };
    return { ok: false, why: error.message, saved: (error as Error & { wrote?: string[] }).wrote ?? [] };
  } finally {
    process.chdir(before);
  }
}

/** The one repo the Brief reads and labels, and a token for it alone. */
async function gitHub(io: Io, slack: SlackModule, cwd: string): Promise<Outcome> {
  io.say("The one GitHub repo Lines reads, and adds labels in. It touches no other.");
  const repo = (await io.ask("Your repo, as owner/name:"))?.trim() ?? "";
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || repo.includes("..")) return { ok: false, why: "that is not a repo, as owner/name." };
  io.say(`Make a fine-grained token at https://github.com/settings/personal-access-tokens/new, for ${repo} alone, with Issues: Read and write.`);
  const token = (await io.ask("The token. It stays hidden:", { hidden: true }))?.trim() ?? "";
  if (!/^(?:github_pat_|gh[pousr]_)[A-Za-z0-9_]{20,}$/.test(token)) return { ok: false, why: "that is not a GitHub token." };
  let status: number;
  try {
    ({ status } = await (io.send ?? fetch)(`https://api.github.com/repos/${repo}/issues?per_page=1`, { redirect: "error", headers: { accept: "application/vnd.github+json", authorization: `Bearer ${token}` } }));
  } catch {
    return { ok: false, why: "GitHub did not answer. Try again in a minute." };
  }
  if (status !== 200) return { ok: false, why: `GitHub will not let that token read ${repo}'s issues.` };
  const saved: string[] = [];
  for (const [name, value, secret] of [["LINES_REPO", repo, false], ["GITHUB_SANDBOX_TOKEN", token, true]] as const) {
    const result = await slack.saveVariable(name, value, { secret, cwd });
    if (!result.ok) return { ...result, saved };
    saved.push(name);
  }
  io.say(`Saved in Vercel, for Production: ${saved.join(", ")}.`);
  return { ok: true, saved };
}

export async function setup(io: Io, flags: Flags): Promise<number> {
  const slack = await load<SlackModule>(io, SLACK);
  if (slack === null) throw new Stop("This copy has nothing to set up.");
  const signIn = await load<SignInModule>(io, SIGN_IN);
  const dryRun = flags["dry-run"] === true;
  const cwd = join(io.root, "agents", "brief");
  const { owner } = await readRuleset((await diskRepo(io.root).read()).files);

  if (dryRun) {
    io.say("A dry run. It says what lines setup would do, asks nothing, and saves nothing.");
    io.say(`Before it: lines init${owner === null ? "" : `, which is done: ${owner}`}; your copy deployed on Vercel once; and vercel link, in agents/brief.`);
    const address = slack.addressOf(flags.address ?? "") ?? "https://lines.example.com";
    io.say(`1. Your Slack. This link makes the app, for ${address}:\n   ${slack.createLink(address)}`);
    io.say("   It would save SLACK_BOT_TOKEN, SLACK_SIGNING_SECRET, LINES_BRIEF_CHANNEL, and LINES_OWNER in your Vercel project.");
    io.say("2. Your repo. It would save LINES_REPO and GITHUB_SANDBOX_TOKEN.");
    io.say("3. Your database. Add Neon from the Vercel Marketplace, or set DATABASE_URL to any Postgres, and run agents/brief/tables.sql in it once.");
    if (signIn) io.say("4. Signing in to your workbench. It opens a page that makes a GitHub App of your own, and saves its keys, each named LINES_GITHUB_ and more, in your Vercel project.");
    return 0;
  }

  if (owner === null) throw new Stop("No one owns this copy yet. Run lines init first.");
  const address = slack.addressOf(flags.address ?? (await io.ask("Your app's address, from its first deploy:")) ?? "");
  if (address === null) throw new Stop("That is not an address Slack can reach, such as https://lines.example.com. Deploy your copy once first.");
  const send = io.send ? { send: io.send } : {};
  io.say("\nYour Slack");
  let ok = done(io, "Slack", await slack.setupSlack({ address, ask: io.ask, say: io.say, cwd, ...send }));
  io.say("\nYour repo");
  ok = done(io, "Your repo", await gitHub(io, slack, cwd)) && ok;
  if (signIn) {
    io.say("\nSigning in to your workbench");
    ok = done(io, "Signing in", await signingIn(io, signIn, address, owner, cwd)) && ok;
  }
  io.say("\nYour database: add Neon from the Vercel Marketplace, or set DATABASE_URL to any Postgres, and run agents/brief/tables.sql in it once. Then deploy again.");
  return ok ? 0 : 1;
}
