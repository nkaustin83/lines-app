// Loads the agent as eve does when Lines starts, its agent file, every channel and every tool, in a process of its own, with
// one thing changed: the Brief's rules list is the one named here, as a yes wrote it in a copy. Says what loaded, what the
// ask tool lists, and what it answers for a name. A throw anywhere is a deploy that would not start, and fails.
//
//   node test/load-agent.mjs <brief-rules.generated.ts of the copy> [a rule's name to ask]
import { createHmac } from "node:crypto";
import { readdirSync } from "node:fs";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";

import { z } from "zod";

const [list, name] = process.argv.slice(2);
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.endsWith("/brief-rules.generated.ts")) return next(pathToFileURL(list).href, context);
    try {
      return next(specifier, context);
    } catch (error) {
      if (!specifier.startsWith(".")) throw error;
      return next(`${specifier}.ts`, context);
    }
  },
});

process.env.SLACK_SIGNING_SECRET = "made-up-signing-secret";
const agent = new URL("../agent/", import.meta.url);
const loaded = {};
for (const folder of ["tools", "channels"]) {
  loaded[folder] = {};
  for (const file of readdirSync(new URL(`${folder}/`, agent)).filter((f) => f.endsWith(".ts"))) loaded[folder][file.slice(0, -3)] = (await import(new URL(`${folder}/${file}`, agent).href)).default;
}
await import(new URL("agent.ts", agent).href);
const { AGENT_AUTHENTICATOR } = await import(new URL("lib/mcp.ts", agent).href);
/** A made-up person's application, as a channel lets one in. */
const someone = { authenticator: AGENT_AUTHENTICATOR, principalId: "u1", principalType: "user", attributes: { role: "member", way: "signed-in", id: "c" } };
const ctx = { session: { auth: { current: someone } } };
const { ask } = loaded.tools;
// No model is ever reached from here, whatever rule is named and whatever keys this machine holds: each rule reads this when asked.
process.env.LINES_DECISION_MODEL = "off";

/** One request to a channel's own route, as it comes from outside, and what it answers: its status and its words. */
async function asked(channel, method, path, { headers = {}, body } = {}) {
  const route = loaded.channels[channel].routes.find((r) => r.method === method && r.path === path);
  if (route === undefined) return null;
  const request = new Request(`https://lines.example${path}`, { method, headers: { host: "lines.example", "content-type": "application/json", ...headers }, ...(body === undefined ? {} : { body }) });
  const response = await route.handler(request, { waitUntil: () => {}, params: {}, requestIp: null, describe: () => Promise.reject(new Error("no tool is listed to a stranger")) });
  return [response.status, await response.text()];
}
// Slack's own first question, signed as Slack signs: a deploy that cannot answer it has lost Slack.
const hello = JSON.stringify({ type: "url_verification", challenge: "made-up-challenge" });
const at = String(Math.floor(Date.now() / 1000));
const slack = await asked("slack", "POST", "/eve/v1/slack", { headers: { "x-slack-request-timestamp": at, "x-slack-signature": `v0=${createHmac("sha256", process.env.SLACK_SIGNING_SECRET).update(`v0:${at}:${hello}`).digest("hex")}` }, body: hello });
const mcp = await asked("mcp", "POST", "/eve/v1/mcp", { headers: { accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
// The address for a key, Phase J, asked by one with a made-up key.
const keyed = await asked("mcp-key", "POST", "/eve/v1/mcp-key", { headers: { accept: "application/json, text/event-stream", authorization: "Bearer lines_made-up" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
const signsIn = (await asked("mcp", "GET", "/.well-known/oauth-protected-resource/eve/v1/mcp"))?.[0] ?? null;
// A person's agent that connected to an earlier build asks this one as it did: no handshake first, and no session named.
const { mcpChannel } = await import("eve/channels/mcp");
const mine = mcpChannel({ auth: async () => someone, agent: false, tools: true }).routes.find((r) => r.method === "POST");
const called = { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "ask", arguments: { rule: name ?? "none", title: "x", body: "" } } };
const told = await mine.handler(new Request("http://127.0.0.1:4999/eve/v1/mcp", { method: "POST", headers: { host: "127.0.0.1:4999", "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-11-25" }, body: JSON.stringify(called) }), {
  describe: async () => ({ name: "Lines", skills: [], tools: [{ approval: true, name: "ask", description: ask.description, inputSchema: { type: "object", properties: {} } }] }),
  invokeTool: async (_, input) => {
    const output = await ask.execute(input, ctx);
    return { outcome: "completed", output, modelOutput: { type: "json", value: output } };
  },
  waitUntil: () => {}, requestIp: null, params: {},
  // What eve hides on a route's own arguments, as it hands them.
  [Symbol.for("eve.route.channelName")]: "mcp",
  [Symbol.for("eve.route.sessionCreator")]: () => { throw new Error("no session starts"); },
  [Symbol.for("eve.route.agentInfoRouteResponse")]: async () => Response.json({ agent: { name: "Lines" } }),
});
const toldWords = await told.text();
// What the Brief's head says when it finds nothing, on this copy's own rules.
const { briefBlocks } = await import(new URL("lib/brief.ts", agent).href);
const { jobs } = await import(new URL("lib/jobs.ts", agent).href);
const quiet = briefBlocks("a/b", [], { noRules: jobs.length === 0 }).text;
/** Every path eve would fix when it builds. They must not turn on a setting, since a build may not have it. */
const routes = Object.entries(loaded.channels).flatMap(([name, channel]) => channel.routes.map((r) => `${name} ${r.method} ${r.path}`)).sort();

process.stdout.write(`\n${JSON.stringify({ slack, mcp: mcp?.[0] ?? null, keyed: keyed?.[0] ?? null, signsIn, routes, tools: Object.keys(loaded.tools).sort(), channels: Object.keys(loaded.channels).sort(), description: ask.description, input: z.toJSONSchema(ask.inputSchema), told: [told.status, toldWords], quiet, answer: name ? await ask.execute({ rule: name, title: "x", body: "" }, ctx) : null })}\n`);
process.exit(0);
