// Loaded before the app, in a proof's own process only, by `--import`. It answers, in place of fetch, the few addresses
// beyond this machine that a proof lets the app reach: GitHub's sign-in, and the AI Gateway, with a made-up model. Nothing
// the app can be set to points here: a deployed app has no such file loaded. Every address it answers is written down.
//
// What it answers, and as whom, comes from STAND_IN, as JSON: { person: { login, id }, says: [{ when, answer }] }.
import { appendFileSync } from "node:fs";

const { person, says } = JSON.parse(process.env.STAND_IN ?? "{}");
const note = (line) => appendFileSync(process.env.STAND_IN_FILE, `${line}\n`);
const json = (body, status = 200) => Response.json(body, { status });
const real = globalThis.fetch;

globalThis.fetch = async (input, init) => {
  const request = new Request(input, init);
  const { origin, pathname } = new URL(request.url);
  const at = origin + pathname;
  if (origin === "https://github.com" || origin === "https://api.github.com") {
    note(`${request.method} ${at}`);
    if (at === "https://github.com/login/oauth/access_token") return json({ access_token: "made-up-person-token", token_type: "bearer", scope: "read:user,user:email" });
    if (at === "https://api.github.com/user") return json({ login: person.login, id: person.id, name: person.login, email: null, avatar_url: "" });
    if (at === "https://api.github.com/user/emails") return json([{ email: `${person.login}@example.com`, primary: true, verified: true }]);
    return json({ message: "Not Found" }, 404);
  }
  if (origin === "https://ai-gateway.vercel.sh") {
    note(`${request.method} ${at}`);
    if (!pathname.endsWith("/language-model")) return json({ error: { message: "not in the stand-in" } }, 404);
    const asked = JSON.stringify(await request.json());
    const { answer } = says.find(({ when }) => asked.includes(when)) ?? says.at(-1);
    return json({
      content: [{ type: "text", text: JSON.stringify(answer) }],
      finishReason: { unified: "stop", raw: "stop" },
      usage: { inputTokens: { total: 1000, noCache: 1000 }, outputTokens: { total: 100, text: 100 } },
      providerMetadata: { gateway: { cost: "0.0003" } },
      warnings: [],
    });
  }
  return real(input, init);
};
