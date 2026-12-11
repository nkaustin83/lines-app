import { defineChannel, OPTIONS, POST } from "eve/channels";

import { answerPreflight, answerTry } from "../lib/try";

// A visitor's try. Off unless LINES_TRY=1. It is handed the request alone: eve's own ways to run a tool or start a
// session are never passed on.
export default defineChannel({
  routes: [POST("/eve/v1/try", (request) => answerTry(request)), OPTIONS("/eve/v1/try", async (request) => answerPreflight(request))],
});
