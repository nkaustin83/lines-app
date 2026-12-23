// The dry run: the eve extension, packed as npm would pack it, installed in a fresh eve app by the steps in each
// rule's SKILL.md, and run. Nothing is published. The app's model is scripted, no decision model is called, and once
// the install is done, every call beyond this machine is stopped.
//
//   node agents/brief/scripts/prove-mount.mjs
import { execSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { check, finish, wait, withEve } from "./harness.mjs";
import { packMount } from "./pack-mount.mjs";
import { asTheyCame, RULES } from "./export-rules.mjs";
import { tempFolder } from "../test/temp.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const temp = tempFolder("lines-mount-");
const app = join(temp, "app");
const put = (file, text) => {
  mkdirSync(dirname(join(app, file)), { recursive: true });
  writeFileSync(join(app, file), text);
};
const { questionFingerprint, jobFromRule } = await import("../../../packages/lane/src/index.ts");

try {
  const tarball = packMount(join(temp, "packed"));
  const listed = execSync(`npm pack --dry-run --json "${tarball}"`, { encoding: "utf8" });
  const files = JSON.parse(listed)[0].files.map((f) => f.path);
  check("The package packs, with a build, a readme, and the licence", ["dist/index.mjs", "README.md", "LICENSE"].every((f) => files.includes(f)), `${files.length} files`);
  check("It holds no source, no test, and no env file", files.every((f) => /^(dist\/|README\.md$|LICENSE$|package\.json$)/.test(f)));
  check("It is still marked private, so nothing can publish it", JSON.parse(readFileSync(join(temp, "packed/build/package.json"), "utf8")).private === true);

  // A fresh eve app, and then SKILL.md's steps, for each rule. Its eve, and the ai that eve needs, are the ones the mount's own
  // package.json names, so they cannot part from it. They are written in the app's file, as eve init writes them, and not in a
  // command: on Windows the shell takes the ^ out of a range that has no quotes, and the lowest version is installed.
  const { dependencies: { ai }, devDependencies: { eve } } = JSON.parse(readFileSync(join(root, "agents/brief/mount/package.json"), "utf8"));
  put("package.json", JSON.stringify({ name: "fresh", private: true, type: "module", dependencies: { ai, eve }, devDependencies: { "just-bash": "^3.6.2" } }, null, 2));
  put("agent/instructions.md", "You are a test.\n");
  // Its model is scripted: it calls the tool its message names, then says what it heard.
  put("agent/agent.ts", `import { defineAgent } from "eve";
import { mockModel } from "eve/evals";
export default defineAgent({
  model: mockModel(({ toolResults, lastUserMessage }) =>
    toolResults.length === 0
      ? { toolCalls: [{ name: lastUserMessage + "__decide", input: { about: "made-up/repo#12", title: "A dark theme", body: "Made-up words." } }] }
      : "Heard: " + JSON.stringify(toolResults)),
});
`);
  const install = (what) => execSync(`pnpm add --ignore-workspace ${what}`, { cwd: app, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  install(`"${tarball}"`); // step 1
  const rules = asTheyCame().map((id) => ({ id })); // whoever owns this copy: it is the package that is proved here
  const act = (text) => text.replace(/    \/\/ Your code goes here[\s\S]*?\n  \},/, '    appendFileSync(process.env.PROOF_FILE!, `${about} ${pick}\\n`);\n  },').replace("import lines", 'import { appendFileSync } from "node:fs";\nimport lines');
  for (const { id } of rules) {
    const name = id.replace(/-/g, "_");
    mkdirSync(join(app, `agent/lib/rules/${id}`), { recursive: true });
    cpSync(join(RULES, id, "rule.json"), join(app, `agent/lib/rules/${id}/rule.json`)); // step 2
    put(`agent/extensions/${name}.ts`, act(readFileSync(join(RULES, id, "eve", `${name}.ts`), "utf8"))); // steps 3 and 4
  }
  check("Nothing of Lines is in the app but the one package", !existsSync(join(app, "node_modules/@eve-lines/lane")) && readdirSync(join(app, "node_modules/@eve-lines")).join() === "eve");

  // The type rule twice more: with a made-up signed line, and as a draft no one accepted.
  const type = JSON.parse(readFileSync(join(RULES, "type/rule.json"), "utf8"));
  const line = { rule: "type", model: "mock/decision-1", file: 0.9, call: 0.5, zeroDataRetention: true, signedBy: "made-up-person", signedAt: "2026-12-10T00:00:00.000Z", evidence: { model: "mock/decision-1", questionFingerprint: questionFingerprint(jobFromRule(type)), cases: 500, rightRate: 0.97, aboveCall: { cases: 300, right: 290 }, aboveFile: { cases: 200, right: 198 }, askedWith: [], report: "made up", measuredAt: "2026-12-10T00:00:00.000Z" } };
  put("agent/lib/rules/signed/lines.json", JSON.stringify({ version: 1, lines: [line] }));
  put("agent/lib/rules/draft/rule.json", JSON.stringify({ ...type, acceptedBy: null, acceptedAt: null }));
  const mountOf = (rule, more) => `import { appendFileSync } from "node:fs";
import lines from "@eve-lines/eve";
import rule from "${rule}" with { type: "json" };
${more.head ?? ""}
export default lines({ rule, ${more.body ?? ""} async act({ about, pick }) { appendFileSync(process.env.PROOF_FILE!, about + " " + pick + "\\n"); } });
`;
  put("agent/extensions/signed.ts", mountOf("../lib/rules/type/rule.json", {
    head: `import signed from "../lib/rules/signed/lines.json" with { type: "json" };
import { Experimental_DecisionMockModelV4 as Mock } from "ai/test";
const model = new Mock({ provider: "mock", modelId: "mock/decision-1", supportedQuestionTypes: ["choice"], doDecide: async () => ({ answers: { pick: { type: "choice", choice: "enhancement", probabilities: { bug: 0.005, enhancement: 0.99, "registry-request": 0.005 } } }, usage: { inputTokens: 1, outputTokens: 0 }, warnings: [], response: { modelId: "mock/decision-1" } }) }) as never;`,
    body: "lines: signed, model,",
  }));
  put("agent/extensions/draft.ts", mountOf("../lib/rules/draft/rule.json", {}));

  execSync("pnpm exec eve build", { cwd: app, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); // step 6
  check("The app builds, with every accepted rule mounted", true, rules.map((r) => r.id).join(", "));

  const proof = join(temp, "acted.txt");
  const acted = () => (existsSync(proof) ? readFileSync(proof, "utf8").trim().split("\n") : []);
  await withEve("mount", { PROOF_FILE: proof, LINES_SPIKE: "", LINES_DECISION_MODEL: "" }, async ({ base, out }) => {
    /** One conversation: calls a mount's tool, answers its question, and says what each side saw. */
    async function talk(tool, answer) {
      const json = { "content-type": "application/json" };
      const { sessionId } = await (await fetch(`${base}/eve/v1/session`, { method: "POST", headers: json, body: JSON.stringify({ message: tool }) })).json();
      const reader = (await fetch(`${base}/eve/v1/session/${sessionId}/stream`)).body.getReader();
      const decoder = new TextDecoder();
      const seen = { asked: null, before: null, output: null, heard: "", outcome: null };
      let buffer = "";
      for (const end = Date.now() + 40_000; Date.now() < end; ) {
        const { value, done } = await Promise.race([reader.read(), wait(15_000).then(() => ({ done: true }))]);
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop();
        for (const fact of lines.filter((l) => l.trim()).flatMap((l) => JSON.parse(l).facts ?? [])) {
          if (fact.type === "interaction.opened" && seen.asked === null) {
            seen.asked = fact.data.request;
            seen.before = acted().length;
            await fetch(`${base}/eve/v1/session/${sessionId}`, { method: "POST", headers: json, body: JSON.stringify({ answers: [{ interactionId: fact.data.interactionId, optionId: answer }] }) });
          }
          if (fact.type === "call.settled") Object.assign(seen, { output: fact.data.output, outcome: fact.data.outcome });
          if (fact.type === "content.completed" && fact.data.phase === "reply") seen.heard = String(fact.data.value);
          if (fact.type === "turn.settled") {
            await reader.cancel().catch(() => {});
            return seen;
          }
        }
      }
      return seen;
    }
    const ids = (asked) => (asked?.options ?? []).map((o) => o.id);

    for (const { id } of rules.filter(({ id }) => JSON.parse(readFileSync(join(RULES, id, "rule.json"), "utf8")).floor === "ask")) {
      const rule = JSON.parse(readFileSync(join(RULES, id, "rule.json"), "utf8"));
      const options = rule.options.map((o) => o.id);
      const count = acted().length;
      const seen = await talk(id.replace(/-/g, "_"), options.at(-1));
      check(`${id}: it asks the rule's own question, with every option`, seen.asked?.prompt.startsWith(rule.question) && ids(seen.asked).join() === [...options, "none-of-these"].join(), `${ids(seen.asked).length} options`);
      check(`${id}: the answer reaches the agent's own code, once, and only after it`, seen.before === count && acted().length === count + 1 && acted().at(-1) === `made-up/repo#12 ${options.at(-1)}`, acted().at(-1));
      check(`${id}: the agent's model hears no option`, seen.heard.includes('"done":true') && !options.some((o) => seen.heard.includes(`"${o}"`)));
    }

    let count = acted().length;
    const none = await talk("type", "none-of-these");
    check("None of these does nothing", none.output?.done === false && acted().length === count);

    const proofRule = await talk("has_proof", "x");
    check("has-proof, with no signed line, asks nothing and does nothing", proofRule.asked === null && proofRule.output?.done === false && acted().length === count);

    const signed = await talk("signed", "enhancement");
    check("With a signed line, a sure answer leads, and still waits for a yes", signed.asked?.prompt.startsWith("Looks like enhancement.") && ids(signed.asked)[0] === "enhancement" && signed.before === count && acted().length === count + 1);

    count = acted().length;
    const draft = await talk("draft", "bug");
    check("A draft no one accepted runs nothing", draft.asked === null && draft.outcome !== "completed" && acted().length === count, draft.outcome);
    check("Once installed, nothing tried to leave this machine", out().every((h) => h === "ai-gateway.vercel.sh"), out().join(", ") || "nothing");
  }, app);
} catch (error) {
  console.error(error.stdout ?? "", error.stderr ?? "", error);
  check("The dry run finished", false);
} finally {
  finish();
}
