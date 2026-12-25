// Phase J, Nate's order of Dec 19, item 6: the address for an application that takes a key, beside /eve/v1/mcp, which is for one
// that signs in. The same ask tool and the same answers. It offers no sign-in, since some applications drop a key where one is
// offered: eve's own plain 401, and no sign-in document. The key is read from the Authorization header alone, by the workbench's
// keyCallerAt, on every call, so Disconnect, or taking the person off, ends it at the next one. What is a 401 and what a 503 is
// lib/mcp.ts's to say.
import { defineChannel } from "eve/channels";
import { mcpChannel } from "eve/channels/mcp";

import { KEY_MCP_PATH } from "../../../../apps/workbench/server/agent-access.ts";
import { keyCallerAt, keyCallerDeps } from "../../../../apps/workbench/server/agent-key.ts";
import { loadSettings } from "../../../../apps/workbench/server/settings.ts";
import { withFreshAsk } from "../lib/ask-rules";
import { keyAuth } from "../lib/mcp";
import { base, outside } from "../lib/sign-in";
import { thePool } from "../lib/store";

const byKey = keyAuth(async (request) => {
  // As every route of the workbench does: the settings first. No database throws, and lets no one in.
  await loadSettings(thePool(), base);
  // Asked for here, so that a fault in making the sign-in is thrown: keyCallerDeps would take it for a Lines that has none.
  if (outside.auth() === null) return "ended";
  const deps = keyCallerDeps({ ...outside, pool: thePool });
  return deps === null ? "ended" : await keyCallerAt(request, outside, deps);
});

const channel = mcpChannel({ auth: byKey, route: KEY_MCP_PATH, agent: false, tools: true });

export default defineChannel({ routes: withFreshAsk(channel.routes, undefined, undefined, { alone: true }) });
