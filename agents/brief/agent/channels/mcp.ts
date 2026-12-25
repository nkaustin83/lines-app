// G2, Nate's redo order of Dec 18: the owner's signed rules, asked by a person's own coding agent. eve's MCP channel, with no
// agent turn: agent is off, and ask is the one tool that answers here, agent/tools/ask.ts. The agent signs in through Lines.
// Who is calling is read again on every call, so Disconnect, or taking the person off, ends it at the next one. What is a 401 and what a
// 503 is lib/mcp.ts's to say.
import { defineChannel, GET, HEAD, OPTIONS } from "eve/channels";
import { oauthResource } from "eve/channels/auth";
import { mcpChannel } from "eve/channels/mcp";
import { requestToResourceInput, verifyAccessTokenRequest } from "better-auth/oauth2";

import { agentSignIn } from "../../../../apps/workbench/server/agent-access.ts";
import { callerAt } from "../../../../apps/workbench/server/agent-caller.ts";
import { agentCallerDeps } from "../../../../apps/workbench/server/agent-sign-in.ts";
import { loadSettings } from "../../../../apps/workbench/server/settings.ts";
import { withFreshAsk } from "../lib/ask-rules";
import { agentAuth, whereToSignIn } from "../lib/mcp";
import { base, env, outside } from "../lib/sign-in";
import { thePool } from "../lib/store";

const signedIn = agentAuth(async (request) => {
  // As every route of the workbench does: the settings first. No database throws, and lets no one in.
  await loadSettings(thePool(), base);
  // Asked for here, so that a fault in making the sign-in is thrown: agentCallerDeps would take it for a Lines that has none.
  if (outside.auth() === null) return "ended";
  const deps = agentCallerDeps({ ...outside, pool: thePool }, { verifyAccessTokenRequest, requestToResourceInput });
  return deps === null ? "ended" : await callerAt("ask", request, outside, deps);
});

const channel = mcpChannel({ auth: whereToSignIn(signedIn, agentSignIn(env), oauthResource), agent: false, tools: true });

// eve fixes a channel's paths when it builds, and makes this one only where the app's address is known. A build that does not know
// it yet would leave an agent with nowhere to learn where to sign in, however Lines is set up later. So the path is always there:
// eve's own answer when there is an address, and a plain 404 until there is.
const WHERE = "/.well-known/oauth-protected-resource/eve/v1/mcp";
const notYet = async () => new Response(null, { status: 404 });
const routes = channel.routes.some((route) => route.path === WHERE) ? channel.routes : [GET(WHERE, notYet), HEAD(WHERE, notYet), OPTIONS(WHERE, notYet), ...channel.routes];

export default defineChannel({ routes: withFreshAsk(routes) });
