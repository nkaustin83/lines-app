import { defineChannel, POST } from "eve/channels";

// Spike only. Runs one tool with no model, no turn, and no person, so the
// approval rule answers alone. Off unless LINES_SPIKE=1, and never on Vercel, whatever is set there.
export default defineChannel({
  routes: [
    POST("/eve/v1/spike/invoke", async (request, { invokeTool }) => {
      if (process.env.LINES_SPIKE !== "1" || process.env.VERCEL_ENV !== undefined) return new Response("Not found", { status: 404 });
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
  ],
});
