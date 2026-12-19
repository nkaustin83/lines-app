// The Brief, shown end to end: the real eve dev, the real schedule, and real signed taps, on a stand-in Slack and a
// stand-in GitHub, with made-up issues. Nothing leaves this machine.
//
//   node agents/brief/scripts/prove-brief.mjs
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { agentDir, BRIEF_CHANNEL, check, COVERED_BY_TWO, finish, OUTSIDE, OWNER, REPO, sendMention, sendTap, standInGitHub, standInSlack, until, wait, withEve } from "./harness.mjs";

const covered = (slack) => check("Slack's two rights cover every call it made", slack.calls.length > 0 && slack.calls.every((c) => COVERED_BY_TWO.includes(c.method)), [...new Set(slack.calls.map((c) => c.method))].join(", "));

const issue = (number, title, labels = []) => ({ number, title, body: "Made-up words.", labels: labels.map((name) => ({ name })) });
const buttons = (blocks) => blocks.filter((b) => b.type === "actions").flatMap((b) => b.elements.map((e) => ({ ...e, block_id: b.block_id })));
const cards = (blocks) => new Map(blocks.filter((b) => b.type === "actions").map((b) => [b.block_id, JSON.stringify([blocks[blocks.indexOf(b) - 1], b])]));
const text = (blocks) => JSON.stringify(blocks);

async function postBrief(base, slack) {
  const r = await fetch(`${base}/eve/v1/dev/schedules/morning-brief`, { method: "POST" });
  const posts = slack.calls.filter((c) => c.method === "chat.postMessage");
  const [ts, blocks] = [...slack.messages].at(-1) ?? [];
  return { status: r.status, sessions: (await r.json()).sessionIds, posts, ts, blocks };
}

try {
  console.log("The Brief, on made-up issues:");
  let slack = await standInSlack();
  let github = await standInGitHub([issue(1, "Dev server crash on start"), issue(2, "A dark theme"), issue(3, "Schedules guide"), issue(4, "Another guide", ["bug"])]);
  await withEve("brief", { SLACK_API_BASE_URL: slack.url, GITHUB_API_BASE_URL: github.url }, async ({ base, out }) => {
    const { status, sessions, posts, ts, blocks } = await postBrief(base, slack);
    check("The schedule posts one Brief, with no agent turn", status === 200 && posts.length === 1 && sessions?.length === 0, `HTTP ${status}, ${posts.length} post`);
    const said = Number(/ (\d+) questions? needs? you\./.exec(blocks[0].text.text)?.[1]);
    check("The count is the questions shown", said === cards(blocks).size, `says ${said}, shows ${cards(blocks).size}`);
    check("It stays inside Slack's 50 blocks", blocks.length <= 50, `${blocks.length} blocks`);
    check("Cards that need nothing sit in one folded group", blocks.filter((b) => b.type === "container" && b.default_collapsed).length === 1);
    check("It ends and says so", text([blocks.at(-1)]).includes("That is all of it."));
    check("The sure one was filed: its label is on the issue", github.calls.some((c) => c.method === "POST" && c.url === `/repos/${REPO}/issues/1/labels`) && text(blocks).includes("Lines put these on by itself"));

    const add = buttons(blocks).find((b) => b.text.text === "Put enhancement on #2" && b.style === "primary");
    await sendTap(base, add, ts, "U0OTHER");
    await wait(1500);
    check("Someone else's tap changes nothing", slack.messages.get(ts) === blocks && !github.calls.some((c) => c.url.includes("/issues/2/labels")) && slack.calls.some((c) => c.method === "chat.postEphemeral" && c.body.user === "U0OTHER"));

    await sendTap(base, add, ts);
    await until(() => slack.messages.get(ts) !== blocks, 8000);
    const after = slack.messages.get(ts);
    const [was, now] = [cards(blocks), cards(after)];
    check("A tap answers only its own card", now.size === was.size - 1 && !now.has(add.block_id) && [...now].every(([id, card]) => was.get(id) === card), `${was.size} cards, then ${now.size}`);
    check("and its label is on the issue", github.calls.some((c) => c.method === "POST" && c.url === `/repos/${REPO}/issues/2/labels`) && text(after).includes("You put *enhancement* on #2 on GitHub."));

    const undo = after.find((b) => b.accessory?.action_id === "lines:undo" && b.text.text.includes("#2"))?.accessory;
    await sendTap(base, undo, ts);
    await until(() => text(slack.messages.get(ts)).includes("You took *enhancement* off #2 on GitHub."), 8000);
    check("Undo takes the label back", github.calls.some((c) => c.method === "DELETE" && c.url === `/repos/${REPO}/issues/2/labels/enhancement`) && text(slack.messages.get(ts)).includes("You took *enhancement* off #2 on GitHub."));

    const list = blocks.find((b) => b.accessory?.options?.some((o) => o.text.text.startsWith("another-area: ")))?.accessory;
    const picked = list?.options.find((o) => o.text.text.startsWith("another-area: "))?.value;
    await sendTap(base, { action_id: "lines:pick", picked }, ts);
    await until(() => text(slack.messages.get(ts)).includes("You put *another-area* on"), 8000);
    check("A pick past the first three is added", text(slack.messages.get(ts)).includes("You put *another-area* on"));
    // A Flag and a Rate, Phase H: a sure no for the crash, and a person's own no, which touches nothing on GitHub.
    check("A Flag's sure no opens no card, and the folded group says its issue", text(blocks).includes("a sure no, so nothing went on and no one is asked. #1") && !blocks.some((b) => b.text?.text.startsWith("*Needs docs, #1*")));
    const order = buttons(blocks).filter((b) => b.block_id === blocks[blocks.findIndex((x) => x.text?.text.startsWith("*Effort of #2*")) + 1]?.block_id).map((b) => b.text.text);
    check("A Rate shows every level, lowest first, the suggested one with its score", order.join() === "Put small on #2,Put medium on #2, 70%,Put large on #2,Leave #2 as it is", order.join("; "));
    const no = buttons(blocks).find((b) => b.text.text === "No, 70%: put nothing on #2");
    const writes = () => github.calls.filter((c) => c.method !== "GET").length;
    const wrote = writes();
    await sendTap(base, no, ts);
    await until(() => text(slack.messages.get(ts)).includes("You said *no* to needs docs for #2"), 8000);
    check("A person's No is kept, and puts nothing on GitHub", text(slack.messages.get(ts)).includes("You said *no* to needs docs for #2") && writes() === wrote);
    check("No label called yes or no was ever put on", github.calls.some((c) => c.body.includes("labels")) && github.calls.every((c) => !/"(yes|no)"/.test(c.body)));
    check("The stand-in GitHub never got the token", github.calls.length > 0 && github.calls.every((c) => c.auth === "Bearer stand-in"));
    covered(slack);
    check("Nothing tried to reach Slack or GitHub", out().every((h) => !OUTSIDE.test(h)), out().join(", "));
  });
  slack.close();
  github.close();

  console.log("\nWith the model off, on the same issues:");
  slack = await standInSlack();
  github = await standInGitHub([issue(1, "Dev server crash on start"), issue(2, "A dark theme"), issue(3, "Schedules guide")]);
  await withEve("off", { SLACK_API_BASE_URL: slack.url, GITHUB_API_BASE_URL: github.url, LINES_DECISION_MODEL: "off" }, async ({ base, storeDir, out }) => {
    const { status, posts, blocks } = await postBrief(base, slack);
    check("The Brief still posts", status === 200 && posts.length === 1);
    const asks = blocks.filter((b) => b.type === "actions").map((b) => blocks[blocks.indexOf(b) - 1].text.text);
    check("Every card asks, and says why", asks.length === 15 && asks.every((t) => t.includes("Lines has no answer from its model this time, so it asks you.")), `${asks.length} cards`);
    check("Nothing is filed", !text(blocks).includes("Lines put these on by itself") && github.calls.every((c) => c.method === "GET"));
    check("No model was asked", !existsSync(join(storeDir, "calls.jsonl")));
    check("Nothing tried to reach Slack or GitHub", out().every((h) => !OUTSIDE.test(h)));
  });
  slack.close();
  github.close();

  console.log("\nThe first real Brief's start: the owner's mention, with the word brief:");
  slack = await standInSlack();
  github = await standInGitHub([issue(1, "A dark theme"), issue(2, "Schedules guide")]);
  await withEve("mention", { SLACK_API_BASE_URL: slack.url, GITHUB_API_BASE_URL: github.url }, async ({ base, out, tries }) => {
    await wait(8000); // eve's own start reaches for the gateway: let that pass.
    const before = tries();
    const posts = () => slack.calls.filter((c) => c.method === "chat.postMessage");

    await sendMention(base, "brief", "U0OTHER");
    await wait(3000);
    check("Someone else asks for one: a short no, and no Brief", posts().length === 0 && slack.calls.some((c) => c.method === "chat.postEphemeral" && c.body.text.startsWith("Only the owner can talk")));
    await sendMention(base, "brief", OWNER, "C0OTHERPLACE");
    await wait(3000);
    check("The owner asks in another channel: no Brief", posts().length === 0);

    await sendMention(base, "brief");
    await until(() => posts().length > 0, 10_000);
    await wait(3000);
    const [post] = posts();
    check("The owner asks in the Brief's channel: one Brief, in that channel", posts().length === 1 && post.body.channel === BRIEF_CHANNEL && post.body.thread_ts === undefined && text(post.body.blocks).includes("That is all of it."));
    check("and no chat turn starts, so no model read the mention", tries() === before, `${tries() - before} calls out`);

    const add = buttons(post.body.blocks).find((b) => b.text.text.startsWith("Put enhancement on #"));
    await sendTap(base, add, [...slack.messages.keys()].at(-1));
    await until(() => github.calls.some((c) => c.method === "POST"), 8000);
    check("Its cards answer a tap", github.calls.some((c) => c.method === "POST" && c.url === `/repos/${REPO}/issues/1/labels`));
    covered(slack);
    check("Nothing tried to reach Slack or GitHub", out().every((h) => !OUTSIDE.test(h)));
  });
  slack.close();
  github.close();

  console.log("\nWhat eve's traces keep of an issue:");
  await withEve("trace", {}, async ({ base }) => {
    const word = `zyxword${Date.now()}`;
    const started = Date.now();
    const r = await fetch(`${base}/eve/v1/spike/invoke`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tool: "decide_issue", input: { subject: "made-up/sandbox#9", title: `A ${word}`, body: word } }) });
    const ran = (await r.json()).outcome === "completed";
    await wait(6000);
    const dir = join(agentDir, ".eve", "traces");
    const files = existsSync(dir) ? readdirSync(dir, { recursive: true }).map((f) => join(dir, f)).filter((f) => statSync(f).isFile() && statSync(f).mtimeMs >= started) : [];
    const kept = files.filter((f) => readFileSync(f).includes(word));
    const named = files.some((f) => readFileSync(f).includes("decide_issue"));
    check("A trace of the tool was written", ran && named, `${files.length} files`);
    check("and it holds none of the issue's words", kept.length === 0);
  });
} catch (error) {
  console.error(error);
  check("The proof finished", false);
} finally {
  finish();
}
