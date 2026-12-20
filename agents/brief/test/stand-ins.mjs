// Loaded before the app, in a proof's own process only, by `--import`. It answers, in place of fetch, the few addresses
// beyond this machine that a proof lets the app reach: GitHub's sign-in, Google's, Resend, and the AI Gateway, with a made-up model. Nothing
// the app can be set to points here: a deployed app has no such file loaded. Every address it answers is written down.
//
// What it answers, and as whom, comes from STAND_IN, as JSON: { person: { login, id }, says: [{ when, answer }] }. With
// { decides: true } it is a decision model too: surely yes, or the first answer there is, for $0.000036. With { google: { sub,
// email, name } } it is Google for that person, and with STAND_IN_MAIL, a file, it is Resend: each email is one line there, as JSON.
import { appendFileSync } from "node:fs";

const { person, says, decides, google } = JSON.parse(process.env.STAND_IN ?? "{}");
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
  if (google !== undefined && at === "https://oauth2.googleapis.com/token") {
    note(`${request.method} ${at}`);
    const now = Math.floor(Date.now() / 1000);
    const part = (said) => Buffer.from(JSON.stringify(said)).toString("base64url");
    // Google's own answer holds who they are, signed. Better Auth reads it from Google itself over TLS, and so checks no signature.
    const said = { iss: "https://accounts.google.com", aud: process.env.LINES_GOOGLE_CLIENT_ID, iat: now, exp: now + 3600, email_verified: true, ...google };
    return json({ access_token: "made-up-google-token", expires_in: 3599, token_type: "Bearer", scope: "openid email profile", id_token: `${part({ alg: "RS256", kid: "made-up" })}.${part(said)}.made-up` });
  }
  if (process.env.STAND_IN_MAIL !== undefined && at === "https://api.resend.com/emails") {
    note(`${request.method} ${at}`);
    const { to, subject, text } = await request.json();
    appendFileSync(process.env.STAND_IN_MAIL, `${JSON.stringify({ to, subject, text })}\n`);
    return json({ id: "made-up" });
  }
  if (origin === "https://ai-gateway.vercel.sh") {
    note(`${request.method} ${at}`);
    if (decides && pathname.endsWith("/decision-model")) return json({ answers: decide((await request.json()).questions), model: request.headers.get("ai-model-id"), usage: { inputTokens: 900, outputTokens: 0 }, providerMetadata: { gateway: { cost: "0.000036" } } });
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

/** The first answer to each question, and sure of it. */
function decide(questions) {
  return Object.fromEntries(Object.entries(questions).map(([id, { type, criteria }]) => {
    if (type === "boolean") return [id, { type, probability: 0.99 }];
    const names = Array.isArray(criteria) ? criteria.map((_, i) => String(i)) : Object.keys(criteria);
    const probabilities = Object.fromEntries(names.map((name, i) => [name, i === 0 ? 0.99 : 0.01 / (names.length - 1)]));
    return [id, type === "score" ? { type, score: 0.01, probabilities } : { type, choice: names[0], probabilities }];
  }));
}
