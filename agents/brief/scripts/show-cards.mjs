// Draws the Brief's cards as they would look, from the Brief's own code, on made-up issues. Nothing is posted, no model
// is asked, and nothing leaves this machine. It writes one page, .lines/cards.html at the repo's root, off git,
// or the file you name.
//
//   node agents/brief/scripts/show-cards.mjs [file]
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import "../test/agent-imports.ts";
import { tempFolder } from "../test/temp.ts";
import { standInGitHub } from "./harness.mjs";
import { drawWords } from "./slack-words.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const out = process.argv[2] === undefined ? join(root, ".lines", "cards.html") : resolve(process.argv[2]);
const OWNER = "slack:T0MADEUP:U0OWNER";

const issues = [];
const github = await standInGitHub(issues);
Object.assign(process.env, {
  LINES_SPIKE: "1", LINES_DECISION_MODEL: "mock", LINES_OWNER: OWNER, LINES_STORE_DIR: tempFolder("lines-cards-"), GITHUB_API_BASE_URL: github.url, LINES_REPO: "made-up/sandbox",
});
const { briefBlocks } = await import("../agent/lib/brief.ts");
const { itemsOf, morningBrief } = await import("../agent/lib/morning.ts");
const { theStore } = await import("../agent/lib/store.ts");
const { answerTap } = await import("../agent/lib/tap.ts");

let number = 0;
const titles = ["Dev server crash on start after upgrade", "A dark theme for the terminal UI", "One step in the schedules guide reads oddly"];
async function morning(model, list) {
  process.env.LINES_DECISION_MODEL = model;
  issues.splice(0, issues.length, ...list.map(([title, ...labels]) => ({ number: (number += 1), title, body: "Made-up words.", labels: labels.map((name) => ({ name })) })));
  const brief = await morningBrief();
  await (await theStore()).saveBrief(brief);
  const items = await itemsOf(brief);
  return { brief, items, ...briefBlocks(brief.repo, items, { waiting: brief.waiting }) };
}
async function taps(blocks, all) {
  let now = blocks;
  const slack = { channelId: "C0BRIEFLINES", request: async (op, body) => (op === "chat.update" && (now = body.blocks), { ok: true }) };
  for (const find of all) {
    const el = find(now);
    await answerTap({ actionId: el.action_id, value: el.value, messageTs: "1.1", userId: "U0OWNER", principalId: OWNER, came: Date.now() }, slack);
  }
  return now;
}
const button = (start) => (blocks) => blocks.filter((b) => b.type === "actions").flatMap((b) => b.elements).find((e) => e.text.text.startsWith(start));
/** A card's button to leave its issue as it is. */
const leave = (about) => (blocks) => blocks[blocks.findIndex((b) => b.text?.text.startsWith(about)) + 1].elements.at(-1);

const shown = [];
const add = (name, why, blocks) => shown.push({ name, why, blocks });
// With the model off, each rule returns its floor, as one with no signed line does: the cards are the same.
const today = await morning("off", titles.map((t) => [t]));
add("With the model off", "Every card asks, and says why. A Sort shows its first three options, each with its sentence, in the rule's own order, and the rest in a list. A Flag shows Yes then No, and a Rate every level, lowest first. Each button says which label goes on which issue, and one leaves the issue as it is.", today.blocks);
const signed = await morning("mock", [[titles[0]], [titles[1]], [titles[2], "bug"]]);
add("With your signed lines", "A sure one is put on by itself, with how sure and the line that let it, and a button to take it off. A likely one leads with its pick. An unsure one asks, and says how sure Lines was and the number it files at. The third issue already had a type label, so type asks nothing there.", signed.blocks);
add("After your taps", "Three taps on the Brief above: yes to the likely card, then taking back the one put on by itself, then leaving a priority as it is. Each answers its own card, says what is on GitHub now, and the count follows.", await taps(signed.blocks, [
  button("Put enhancement on #"),
  (blocks) => blocks.find((b) => b.accessory?.action_id === "lines:undo").accessory,
  leave("*Priority of #" + (number - 2)),
]));
// A Flag and a Rate by themselves: one Lines suggests, one it is unsure of, one it puts on by itself, and a sure no.
const ofForms = (items) => items.filter((i) => i.job.form !== undefined);
const forms = await morning("mock", [[titles[1]], [titles[2]], ["The docs say the wrong port"], [titles[0]]]);
const drawn = briefBlocks(forms.brief.repo, ofForms(forms.items));
add("A Flag and a Rate, with your signed lines", "The first issue: Lines suggests an answer, marked with its score. The second: it is unsure, so it suggests none. The third: a sure yes puts on the label named after the rule. The last: a sure no puts nothing on and asks no one, so it is one line in the folded group.", drawn.blocks);
await taps(drawn.blocks, [button("No, "), button("Yes: put"), leave("*Effort of #" + (number - 3))]);
add("A Flag and a Rate, after your taps", "No to the first, which puts nothing on GitHub. Yes to the second. And the first issue's effort left as it is, which says nothing of the answer.", briefBlocks(forms.brief.repo, ofForms(await itemsOf(forms.brief))).blocks);
add("When Undo gets too common", "At 3 undos in the last 20 it filed, a rule stops filing by itself, and the Brief says so. Only you can start it again.", briefBlocks(today.brief.repo, today.items, { shut: ["type"] }).blocks);
const busy = await morning("off", Array.from({ length: 12 }, (_, i) => [`Made-up issue ${i + 1}`]));
add("A busy morning: twelve new issues", "Slack allows 50 blocks in a message. The Brief takes the oldest issues that fit, and says how many wait.", busy.blocks);
add("A morning with nothing new", "", (await morning("off", [])).blocks);
github.close();

const esc = (s) => s.replace(/"/g, "&quot;");
const el = (e) =>
  e.type === "static_select"
    ? `<select aria-label="${esc(e.placeholder.text)}"><option>${e.placeholder.text}</option>${e.options.map((o) => `<option>${o.text.text}</option>`).join("")}</select>`
    : `<button class="${e.style ?? ""}">${e.text.text}</button>`;
const draw = (b) => {
  if (b.type === "section") return `<div class="s"><div>${drawWords(b.text.text)}</div>${b.accessory ? `<div>${el(b.accessory)}</div>` : ""}</div>`;
  if (b.type === "actions") return `<div class="a">${b.elements.map(el).join("")}</div>`;
  if (b.type === "context") return `<div class="c">${b.elements.map((e) => drawWords(e.text)).join(" ")}</div>`;
  if (b.type === "container") return `<details><summary>${b.title.text}</summary>${b.child_blocks.map(draw).join("")}</details>`;
  throw new Error(`No drawing for a ${b.type} block.`);
};
const builder = (blocks) => `https://app.slack.com/block-kit-builder/#${encodeURIComponent(JSON.stringify({ blocks }))}`;
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>The Brief's cards</title><style>
:root{--ink:#1d1c1d;--soft:#616061;--line:#dddddd;--page:#f4f4f4;--card:#fff;--go:#007a5a}
@media(prefers-color-scheme:dark){:root{--ink:#e8e8e8;--soft:#a5a5a5;--line:#3f4145;--page:#121416;--card:#1a1d21;--go:#148567}}
body{margin:0;background:var(--page);color:var(--ink);font:15px/1.47 Lato,system-ui,sans-serif}main{max-width:720px;margin:0 auto;padding:40px 16px 80px}
h1{font-size:24px;margin:0 0 4px}h2{font-size:17px;margin:44px 0 2px}p{margin:0 0 12px;color:var(--soft)}a{color:inherit}
.post{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:16px 20px}.who{font-weight:900}.who span{font-weight:400;font-size:11px;background:var(--line);border-radius:2px;padding:1px 4px;margin-left:6px}
.s{display:flex;gap:16px;justify-content:space-between;margin:10px 0 4px}.s>div:first-child{min-width:0;overflow-wrap:anywhere}.a{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 8px}.c{color:var(--soft);font-size:13px;margin-top:8px}
button,select{font:700 13px Lato,system-ui,sans-serif;color:var(--ink);background:var(--card);border:1px solid var(--line);border-radius:8px;padding:6px 12px;max-width:170px}button.primary{background:var(--go);border-color:var(--go);color:#fff}
details{border:1px solid var(--line);border-radius:8px;padding:6px 12px;margin:10px 0}summary{cursor:pointer;font-weight:700}
</style><main><h1>The Brief's cards</h1><p>Drawn from the Brief's own code, on made-up issues. Nothing here was posted, and nothing on this page does anything. Slack's own drawing will differ a little: each link opens the same card in Slack's Block Kit Builder, which posts nothing.</p>
${shown.map((s) => `<h2>${s.name}</h2><p>${s.why} ${s.blocks.length} blocks. <a href="${builder(s.blocks)}" target="_blank" rel="noreferrer">See it in Slack's own builder</a></p><div class="post"><div class="who">Lines<span>APP</span></div>${s.blocks.map(draw).join("")}</div>`).join("\n")}
</main></html>\n`);
console.log(`Drawn, and nothing posted: ${pathToFileURL(out).href}`);
