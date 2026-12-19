// The rules the ask tool answers, made each time Lines starts from the one list every yes writes: each rule accepted, on, and
// signed, whether the Brief runs it or it is kept for when asked.
// There is no file for a rule, and no script to run: sign, Off, On, Undo or delete one, and the next deploy's tool says so.
import type { Channel, RouteHandlerArgs as RouteArgs } from "eve/channels";

import { allJobs, signedLineOf } from "./lane";
import { askDescription, type SignedRule } from "./mcp";
import { prices, type PriceBook } from "./prices";

export const askRules: readonly SignedRule[] = allJobs.flatMap((job) => {
  const line = signedLineOf(job);
  return line === null ? [] : [{ job, model: line.model }];
});

/** The ask tool's name: its file's, agent/tools/ask.ts. */
export const ASK = "ask";

/**
 * The MCP channel's routes, with ask's description made fresh each time a caller asks for the tool list, so a price that came
 * after Lines started is in it. eve keeps the description a tool had when it loaded; a route is handed `describe`, the agent
 * as eve tells it, and this answers the same with that one tool's words made again.
 *
 * It must never be why MCP, or Lines, fails: the orchestrator's condition, Dec 18. So it copies nothing of eve's, since eve
 * hides a route's own context on the arguments; it puts one property on them and leaves the rest alone. And where anything is
 * not the shape it knows, or throws, as Lines loads or as it is asked, eve gets its own back as it gave it. The caller then
 * gets the tool with no price. Its rules are right either way: they come from the load, not from here.
 *
 * `alone` leaves every other tool out, for the key address, by the orchestrator's call of Dec 19: eve lists every tool or none,
 * and runs only one it listed. Where this cannot be done, eve lists them all, and the Brief's own still refuse.
 */
export function withFreshAsk(routes: Channel["routes"], rules: readonly SignedRule[] = askRules, book: Pick<PriceBook, "now"> = prices, { alone = false } = {}): Channel["routes"] {
  try {
    return routes.map((route) => {
      if (route.method === "WEBSOCKET" || typeof route.handler !== "function") return route;
      const { handler } = route;
      return {
        ...route,
        handler: (request, args) => {
          freshen(args, rules, book, alone);
          return handler(request, args);
        },
      };
    });
  } catch {
    return routes;
  }
}

type Described = { describe(): Promise<AgentTold> };
type AgentTold = Awaited<ReturnType<RouteArgs["describe"]>>;

/** Arguments already seen to, so one object handed twice is not wrapped twice. */
const seen = new WeakSet<object>();

/** Puts the fresh `describe` on eve's own arguments, or leaves them as they are. It never throws. */
function freshen(args: Described, rules: readonly SignedRule[], book: Pick<PriceBook, "now">, alone: boolean): void {
  try {
    if (typeof args.describe !== "function" || seen.has(args)) return;
    const asEveTells = args.describe.bind(args);
    Object.defineProperty(args, "describe", {
      configurable: true,
      enumerable: true,
      writable: true,
      async value() {
        // What eve itself throws here is eve's to answer, as it would with no wrapper.
        const told = await asEveTells();
        const agent = alone && Array.isArray(told.tools) ? { ...told, tools: told.tools.filter((tool) => tool.name === ASK) } : told;
        try {
          const description = askDescription(rules, await book.now());
          return { ...agent, tools: agent.tools.map((tool) => (tool.name === ASK ? { ...tool, description } : tool)) };
        } catch {
          return agent;
        }
      },
    });
    seen.add(args);
  } catch {
    // Not the shape this knows: eve's own arguments go on, untouched.
  }
}
