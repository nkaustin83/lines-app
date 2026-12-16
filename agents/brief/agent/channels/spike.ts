import { defineChannel, DELETE, GET, HEAD, OPTIONS, PATCH, POST, PUT } from "eve/channels";

import { noSuchRoute, spikeIsOpen } from "../lib/gone";

const PATH = "/eve/v1/spike/invoke";

// Spike only. Runs one tool with no model, no turn, and no person, so the approval rule answers alone. Nate's words to
// the runs lane, Dec 10: remove the Dec 7 spike deployment from production. So every method answers as if no route were
// here wherever VERCEL_ENV is set at all, before anything runs, and POST runs a tool only on this machine, for the proofs.
export default defineChannel({
  routes: [
    POST(PATH, async (request, { invokeTool }) => {
      if (!spikeIsOpen()) return noSuchRoute(request);
      const { tool, input, as } = (await request.json()) as {
        tool: string;
        input: unknown;
        as?: "app" | "person";
      };
      const auth =
        as === "person"
          ? {
              authenticator: "spike",
              principalId: "spike:person",
              principalType: "user",
              attributes: {},
            }
          : { authenticator: "app", principalId: "eve:app", principalType: "runtime", attributes: {} };
      const outcome = await invokeTool(tool, input as Record<string, unknown>, { auth });
      return Response.json(outcome);
    }),
    GET(PATH, async (request) => noSuchRoute(request)),
    HEAD(PATH, async (request) => noSuchRoute(request)),
    PUT(PATH, async (request) => noSuchRoute(request)),
    PATCH(PATH, async (request) => noSuchRoute(request)),
    DELETE(PATH, async (request) => noSuchRoute(request)),
    OPTIONS(PATH, async (request) => noSuchRoute(request)),
  ],
});
