// Who may apply a card. Ruled by Nate on Dec 7: only him. Anyone else's tap does nothing and says why.
// The owner is a Slack identity in the form slack:<team>:<user>, set in LINES_OWNER.
// With no owner set, nobody may apply. It fails closed.

export type TapVerdict = { readonly ok: true } | { readonly ok: false; readonly why: string };

export function mayApply(principalId: string, owner: string | undefined): TapVerdict {
  if (!owner || !/^slack:[A-Z0-9]+:[A-Z0-9]+$/.test(owner)) {
    return { ok: false, why: "Nobody can apply cards yet: this Brief has no owner set. Your tap changed nothing." };
  }
  if (principalId !== owner) {
    return { ok: false, why: "Only the owner of this Brief can apply its cards. Your tap changed nothing." };
  }
  return { ok: true };
}

/** What someone else is told when they mention Lines. */
export const ONLY_OWNER_TALKS = "Only the owner can talk to Lines. Nothing was done.";

/**
 * What a mention gets: only the owner talks to Lines, by a mention in the Brief's channel. The owner, there, may talk. Anyone
 * else there gets a short no. Anywhere else, a bot, or no one known: silence.
 */
export function answerMention(m: {
  readonly principalId: string | null;
  readonly isBot: boolean;
  readonly channelId: string;
  /** Null when no channel is set: then Lines answers no one. */
  readonly briefChannel: string | null;
  readonly owner: string | undefined;
}): "talk" | "no" | "silence" {
  if (m.channelId !== m.briefChannel || m.isBot || m.principalId === null) return "silence";
  return mayApply(m.principalId, m.owner).ok ? "talk" : "no";
}
