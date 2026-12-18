// Better Auth over a made-up Postgres and a made-up GitHub, for the tests and for prove.mjs. The Postgres is a real one, in
// memory. The GitHub is a stand-in for the three addresses Better Auth calls, put in place of fetch, so nothing leaves this machine.
import { createHash } from "node:crypto";

/** A pg Pool, as much of one as Better Auth uses, over PGlite. */
export function poolOver(db) {
  const query = async (text, values) => {
    const r = await db.query(text, values);
    return { rows: r.rows, rowCount: r.affectedRows || r.rows.length, command: String(text).trim().split(/\s/, 1)[0].toUpperCase() };
  };
  return { query, connect: async () => ({ query, release() {} }), end: async () => {} };
}

export const TOKEN = ["ghu", "madeUpTokenNobodyShouldEverSee"].join("_");
export const CLIENT_SECRET = "made-up-client-secret";

/**
 * GitHub's half. `says` is what it answers with, and may be changed between two sign-ins. It checks the proof a real one
 * would: the code, the secret, and that the verifier is the challenge's.
 */
export function madeUpGitHub() {
  const github = { says: { login: "ana", id: 7, name: "Ana", email: "ana@example.com", verified: true, expires: 28800 }, challenge: "", calls: [], breaks: null, token: TOKEN };
  const json = (body, status = 200) => Response.json(body, { status });
  github.fetch = async (input, init = {}) => {
    const request = new Request(input, init);
    const { origin, pathname } = new URL(request.url);
    const at = origin + pathname;
    github.calls.push(`${request.method} ${at}`);
    if (github.breaks === at) throw new Error(`could not reach GitHub with ${CLIENT_SECRET} and ${TOKEN}`);
    if (at === "https://github.com/login/oauth/access_token") {
      const sent = new URLSearchParams(await request.text());
      github.sent = sent;
      if (sent.get("client_secret") !== CLIENT_SECRET) return json({ error: "incorrect_client_credentials" });
      if (sent.get("grant_type") === "refresh_token") return sent.get("refresh_token") === "ghr_madeUp" && github.says.refreshes !== false ? json({ access_token: `${TOKEN}2`, refresh_token: "ghr_madeUp2", expires_in: 28800, refresh_token_expires_in: 15897600, token_type: "bearer" }) : json({ error: "bad_refresh_token" });
      const proof = createHash("sha256").update(sent.get("code_verifier") ?? "").digest("base64url");
      if (sent.get("code") !== "good" || proof !== github.challenge) return json({ error: "bad_verification_code" });
      return json({ access_token: github.token, refresh_token: "ghr_madeUp", expires_in: github.says.expires, refresh_token_expires_in: 15897600, scope: "", token_type: "bearer" });
    }
    if (!github.token || request.headers.get("authorization") !== `Bearer ${github.token}`) return json({ message: "Bad credentials" }, 401);
    const { login, id, name, email, verified, status = 200 } = github.says;
    if (at === "https://api.github.com/user") return json({ login, id, name, email: null, avatar_url: github.says.avatar ?? "" }, status);
    if (at === "https://api.github.com/user/emails") return json(email ? [{ email, primary: true, verified }] : []);
    throw new Error(`nothing here calls ${at}`);
  };
  return github;
}

/** One Lines' sign-in, whole: its database with the tables made, its GitHub in place of fetch, and Better Auth over both. */
export async function madeUpAuth({ betterAuth, getMigrations, PGlite, signInOptions }, env, kit = {}) {
  const db = new PGlite();
  const pool = poolOver(db);
  const options = signInOptions(env, pool, kit);
  if (!options) throw new Error("the made-up settings lack something");
  const quiet = { ...options, logger: { disabled: true } };
  await (await getMigrations(quiet)).runMigrations();
  const auth = betterAuth(quiet);
  const rows = async (table) => (await db.query(`select * from "${table}"`)).rows;
  return { db, pool, auth, rows };
}
