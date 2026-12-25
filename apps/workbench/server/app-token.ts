// Writes for a person with no GitHub, by Nate's order of Dec 16, Phase C, C6: "A person with no GitHub writes through Lines' own
// GitHub App: an installation token on the rules repo, made from the app's private key, kept sealed in the owner's Postgres. The
// commit message names the person and their Lines account number. The owner may set the copy to "own tokens only", which keeps
// today's rule for everyone. token() never falls back to another person's token."
//
// The key reaches the owner's Postgres by the owner's own press alone: they paste it in Settings, People, the server seals it, and no one
// reads it back, not even them. An installation token is never a person's: it is the App's, for the rules repo, for an hour.
//
// It imports nothing that is not node's own.
import { createCipheriv, createDecipheriv, createPrivateKey, hkdfSync, randomBytes, sign } from "node:crypto";

import { answer, bodyOf, no, type Route } from "./hosted.ts";
import { AT, type Env, type Outside, owner } from "./sign-in.ts";
import { asking, LOOK_AGAIN, stepOf, trouble } from "./trouble.ts";

export const APP_KEY = `${AT}/app-key`;
export type AppPool = { query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> };

/** The seal's own key, from BETTER_AUTH_SECRET, for one use alone: the same secret, but never the same key for two uses. */
const sealKey = (secret: string, purpose: string): Buffer => Buffer.from(hkdfSync("sha256", secret, purpose, "v1", 32));
/** The App's key's purpose, as it was first sealed: a key kept before this reads as it did. */
const APP_SEAL = "lines app key";

/** Seals a private key with AES-256-GCM: v1.<iv>.<tag>.<sealed>, each base64url. Anyone with the database alone has nothing. */
export function seal(secret: string, plain: string, purpose = APP_SEAL): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", sealKey(secret, purpose), iv);
  const sealed = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv, c.getAuthTag(), sealed].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}
/** The key a seal holds, or null when it was not sealed with this secret, or has been changed. */
export function unseal(secret: string, sealedText: string, purpose = APP_SEAL): string | null {
  const [v, iv, tag, sealed, ...more] = sealedText.split(".");
  // An empty value seals to an empty last part: "" is a value, as the morning switch's off is.
  if (v !== "v1" || !iv || !tag || sealed === undefined || more.length) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", sealKey(secret, purpose), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(sealed, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** A GitHub App's private key, as GitHub gives one: an RSA key in PEM. Null when it is not one. */
export function appKeyOf(text: unknown): string | null {
  if (typeof text !== "string" || text.length > 10_000 || !/-----BEGIN (RSA )?PRIVATE KEY-----/.test(text)) return null;
  try {
    const key = createPrivateKey(text.trim());
    return key.asymmetricKeyType === "rsa" ? text.trim() : null;
  } catch {
    return null;
  }
}

/** The App's own JWT, for 9 minutes, signed with its key, as GitHub asks: RS256, issued by the App's Client ID. */
export function appJwt(clientId: string, key: string, nowMs: number): string {
  const part = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(nowMs / 1000);
  const body = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iat: now - 60, exp: now + 9 * 60, iss: clientId })}`;
  return `${body}.${sign("sha256", Buffer.from(body), createPrivateKey(key)).toString("base64url")}`;
}

/** What the owner set: whether a key is kept, when, and "own tokens only". */
export type AppSettings = { kept: boolean; keptAt: string | null; ownTokensOnly: boolean };

async function settingsOf(pool: () => AppPool): Promise<AppSettings & { sealed: string | null }> {
  const [row] = (await pool().query(`select "sealed", "kept_at", "own_tokens_only" from "lines_app" where "id" = 'app'`)).rows;
  return { kept: typeof row?.["sealed"] === "string", keptAt: row?.["kept_at"] ? new Date(String(row["kept_at"])).toISOString() : null, ownTokensOnly: row?.["own_tokens_only"] === true, sealed: typeof row?.["sealed"] === "string" ? row["sealed"] : null };
}

const GITHUB_API = "https://api.github.com";
/** Each installation token, for its repo, until 5 minutes before GitHub ends it. */
const made = new Map<string, { token: string; until: number }>();

/**
 * The App's installation token for the rules repo, or null: no key kept, the owner set "own tokens only", the App is not installed
 * there, or GitHub said no. It is made for that one repo alone, with what the App itself may do there. It throws where GitHub gave no
 * answer, which says nothing of the owner's key.
 */
export async function appToken(env: Env, pool: () => AppPool, repo: { owner: string; repo: string }, how: { send?: typeof fetch; now?: () => number } = {}): Promise<string | null> {
  return tokenFor(env, pool, repo, { ...how, forPeople: true });
}

/**
 * The App's installation token for a repo, for the Brief itself, Phase D, agreed with the runs lane: to read LINES_REPO's issues and
 * label them where no GITHUB_SANDBOX_TOKEN is set. "Own tokens only" is about what people write, so it does not hold here. It throws,
 * in plain words, when there is none.
 */
export async function installationToken(env: Env, pool: () => AppPool, repo: { owner: string; repo: string }, how: { send?: typeof fetch; now?: () => number } = {}): Promise<string> {
  const token = await tokenFor(env, pool, repo, { ...how, forPeople: false });
  if (!token) throw new Error(`Lines' GitHub App has no token for ${repo.owner}/${repo.repo}: its key is not kept, or it is not installed there.`);
  return token;
}

async function tokenFor(env: Env, pool: () => AppPool, repo: { owner: string; repo: string }, { send = fetch, now = Date.now, forPeople }: { send?: typeof fetch; now?: () => number; forPeople: boolean }): Promise<string | null> {
  const clientId = env["LINES_GITHUB_CLIENT_ID"];
  const secret = env["BETTER_AUTH_SECRET"];
  if (!clientId || !secret || secret.length < 32) return null;
  const set = await settingsOf(pool);
  if ((forPeople && set.ownTokensOnly) || !set.sealed) return null;
  const at = `${repo.owner}/${repo.repo}`.toLowerCase();
  const had = made.get(at);
  if (had && had.until > now()) return had.token;
  const key = unseal(secret, set.sealed);
  if (!key) return null;
  try {
    const headers = { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", authorization: `Bearer ${appJwt(clientId, key, now())}` };
    return await asking("GitHub", async () => {
      const said = async (r: Response): Promise<Record<string, unknown> | null> => {
        // A fault of GitHub's own is no answer, and no word on the key.
        if (r.status >= 500) throw new Error("GitHub had a fault of its own.");
        return r.ok ? ((await r.json()) as Record<string, unknown>) : null;
      };
      const found = await said(await send(`${GITHUB_API}/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/installation`, { headers }));
      if (typeof found?.["id"] !== "number") return null;
      const got = await said(await send(`${GITHUB_API}/app/installations/${found["id"]}/access_tokens`, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ repositories: [repo.repo] }) }));
      const { token, expires_at } = got ?? {};
      if (typeof token !== "string" || !token) return null;
      const ends = typeof expires_at === "string" ? Date.parse(expires_at) : now() + 60 * 60_000;
      made.set(at, { token, until: ends - 5 * 60_000 });
      return token;
    });
  } catch (e) {
    // The Brief, and the setup page, are told that there is none, as they were.
    if (forPeople) throw e;
    return null;
  }
}
/** For the tests: forget every token made. */
export const forgetAppTokens = () => made.clear();

const NOT_A_KEY = "That is not a GitHub App's private key. On GitHub, in your App's settings, Generate a private key gives a .pem file: paste all of it, from -----BEGIN to the end. Nothing changed.";

/** The owner's own: whether a key is kept, a press that keeps one, and "own tokens only". Nothing here ever gives a key back. */
export function appKeyRoutes(pool: () => AppPool, outside: Outside): Route[] {
  const db: AppPool = { query: (sql, values) => asking("the database", () => pool().query(sql, values)) };
  const look = owner(async (request) => {
    const step = stepOf(request, LOOK_AGAIN);
    step.doing = "app key";
    try {
      const { sealed: _sealed, ...set } = await settingsOf(() => db);
      return answer(200, set);
    } catch (e) {
      return trouble(e, step);
    }
  }, outside);
  const press = owner(async (request) => {
    const b = await bodyOf(request);
    const secret = outside.env["BETTER_AUTH_SECRET"] ?? "";
    const step = stepOf(request, LOOK_AGAIN);
    step.doing = b?.["do"] === "keep" ? "keep the app key" : "own tokens only";
    try {
      if (b?.["do"] === "keep") {
        const key = appKeyOf(b["key"]);
        if (!key) return no(400, NOT_A_KEY);
        await db.query(`insert into "lines_app" ("id", "sealed", "kept_at") values ('app', $1, now()) on conflict ("id") do update set "sealed" = excluded."sealed", "kept_at" = excluded."kept_at"`, [seal(secret, key)]);
        forgetAppTokens();
      } else if (b?.["do"] === "own-tokens-only" && typeof b["on"] === "boolean") {
        await db.query(`insert into "lines_app" ("id", "own_tokens_only") values ('app', $1) on conflict ("id") do update set "own_tokens_only" = excluded."own_tokens_only"`, [b["on"]]);
      } else return no(400, "That is not a press Lines knows. Nothing changed.");
      const { sealed: _sealed, ...set } = await settingsOf(() => db);
      return answer(200, set);
    } catch (e) {
      return trouble(e, step);
    }
  }, outside);
  return [
    { method: "GET", path: APP_KEY, handler: look },
    { method: "POST", path: APP_KEY, handler: press },
  ];
}
