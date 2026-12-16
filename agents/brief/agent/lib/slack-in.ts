// What comes in from Slack, when its keys are kept sealed in Postgres by the setup page, rather than set in Vercel: the
// check that Slack sent it, and the owner's claim by a code. Nate's order of Dec 16, Phase D, D5. No eve import, so a test
// can hold it.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/** How old a request from Slack may be: five minutes, as Slack's own guide and eve's check have it. */
export const SKEW_SECONDS = 300;

/**
 * Slack's v0 signature over a request, checked with the signing secret: HMAC-SHA256 of `v0:<timestamp>:<body>`, compared in
 * constant time, at most SKEW_SECONDS old or ahead. The body, for eve to read, when it is Slack's; false for anything else,
 * and when there is no secret. eve takes it as its webhookVerifier, which stands in for its own check.
 */
export function verifySlack(headers: Headers, body: string, secret: string | undefined, now: number = Date.now()): string | false {
  if (!secret) return false;
  const at = headers.get("x-slack-request-timestamp") ?? "";
  const signature = headers.get("x-slack-signature") ?? "";
  if (!/^\d{1,12}$/.test(at) || !/^v0=[0-9a-f]{64}$/.test(signature)) return false;
  if (Math.abs(now / 1000 - Number(at)) > SKEW_SECONDS) return false;
  const expected = `v0=${createHmac("sha256", secret).update(`v0:${at}:${body}`).digest("hex")}`;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(signature)) ? body : false;
}

/** The claim the setup page keeps while the Brief has no owner: a hash of its code, when it ends, and its wrong tries. */
export interface Claim {
  readonly hash: string;
  readonly until: string;
  readonly tries: number;
}

/** How many wrong codes end a claim. */
export const CLAIM_TRIES = 3;

/** A kept claim, or null for none, an ended one, or one that is not a claim. */
export function claimOf(kept: string | undefined): Claim | null {
  if (!kept) return null;
  try {
    const { hash, until, tries = 0 } = JSON.parse(kept) as Record<string, unknown>;
    if (typeof hash !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(hash)) return null;
    if (typeof until !== "string" || Number.isNaN(Date.parse(until))) return null;
    if (typeof tries !== "number" || !Number.isInteger(tries) || tries < 0) return null;
    return { hash, until, tries };
  } catch {
    return null;
  }
}

/** The code's hash as the setup page keeps it: SHA-256 over its 6 digits, base64url, with no padding. */
export function codeHash(code: string): string {
  return createHash("sha256").update(code, "ascii").digest("base64url");
}

/** A mention's words with the mentions taken out: a claim is the code alone. */
function codeIn(text: string): string | null {
  const words = text.replace(/<@[A-Z0-9]+(?:\|[^>]*)?>/g, "").trim();
  return /^\d{6}$/.test(words) ? words : null;
}

export type ClaimAnswer =
  /** Not a claim: the mention goes on as any other. */
  | { readonly kind: "none" }
  /** The code is right: this person owns the Brief now, and the claim ends. */
  | { readonly kind: "owner"; readonly owner: string; readonly keep: ""; readonly say: string }
  /** A wrong code, or an ended claim: what to keep in its place, null to keep nothing new, and what to tell them alone. */
  | { readonly kind: "refused"; readonly keep: string | null; readonly say: string };

export const SAY_OWNER = "You own this Brief now. Only you can apply its cards and talk to Lines.";
export const SAY_WRONG = "That is not the code. Nothing was done.";
export const SAY_ENDED = "That code has ended. Make a new one on your setup page.";
export const SAY_LAST = "That was the third wrong code, so the code has ended. Make a new one on your setup page.";
export const SAY_NONE = "There is no code to claim this Brief. Make one on your setup page.";

/**
 * A mention, read for the owner's claim. Only while the Brief has no owner, in its own channel, from a person, with the code
 * alone. A right code makes that person the owner, and the claim ends. A wrong one counts, and the third ends the claim. A
 * code after the claim has ended is told so. Nothing here starts a turn, and no model reads it.
 */
export function answerClaim(m: {
  readonly text: string;
  readonly principalId: string | null;
  readonly isBot: boolean;
  readonly channelId: string;
  readonly briefChannel: string | null;
  readonly owner: string | undefined;
  readonly kept: string | undefined;
  readonly now: number;
}): ClaimAnswer {
  if (m.owner || m.isBot || m.principalId === null || m.briefChannel === null || m.channelId !== m.briefChannel) return { kind: "none" };
  if (!/^slack:[A-Z0-9]+:[A-Z0-9]+$/.test(m.principalId)) return { kind: "none" };
  const code = codeIn(m.text);
  if (code === null) return { kind: "none" };
  const claim = claimOf(m.kept);
  if (claim === null) return { kind: "refused", keep: null, say: m.kept ? SAY_ENDED : SAY_NONE };
  if (Date.parse(claim.until) <= m.now || claim.tries >= CLAIM_TRIES) return { kind: "refused", keep: "", say: SAY_ENDED };
  const right = timingSafeEqual(Buffer.from(codeHash(code)), Buffer.from(claim.hash));
  if (right) return { kind: "owner", owner: m.principalId, keep: "", say: SAY_OWNER };
  const tries = claim.tries + 1;
  if (tries >= CLAIM_TRIES) return { kind: "refused", keep: "", say: SAY_LAST };
  return { kind: "refused", keep: JSON.stringify({ hash: claim.hash, until: claim.until, tries }), say: SAY_WRONG };
}
