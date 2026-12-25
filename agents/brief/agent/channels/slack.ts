import { defaultSlackAuth, slackChannel } from "eve/channels/slack";

import { settingOf } from "../../../../apps/workbench/server/setting-of.ts";
import { answerTo, briefChannel, keepSetting, linesEnv, linesEnvFresh, slackFetch } from "../lib/outside";
import { answerMention, mayApply, ONLY_OWNER_TALKS } from "../lib/owner";
import { answerClaim, cameAt, keepClaim, noteCame, typingOnceKept, verifySlack } from "../lib/slack-in";
import { asksForBrief, briefOnAsk } from "../lib/post";
import { answerTap } from "../lib/tap";

// Every Slack call goes through slackFetch, the one door. No apiBaseUrl is passed: with one, eve would send a call to
// any other address around the door.
export default slackChannel({
  botName: "Lines",
  api: { fetch: slackFetch() },
  uploadPolicy: "disabled",
  // eve's "Thinking..." only once the Brief has a channel: before, the door would refuse it, and log that it did.
  renderers: [{ received: typingOnceKept(() => briefChannel()) }],

  // SLACK_BOT_TOKEN and SLACK_SIGNING_SECRET: set in Vercel, or kept sealed by the setup page, Phase D, read when asked, so
  // neither waits on a redeploy. eve 1.19.0 still takes the signing secret as a string alone (its src/channels/slack/types.ts:324), so Slack's
  // signature is checked here, by verifySlack, as eve's webhookVerifier, which reads the settings first on every request.
  credentials: {
    botToken: async () => (await linesEnvFresh("SLACK_BOT_TOKEN")).SLACK_BOT_TOKEN || refuseNoToken(),
    webhookVerifier: async (request, body) => {
      const came = Date.now();
      const read = verifySlack(request.headers, body, (await linesEnvFresh("SLACK_SIGNING_SECRET")).SLACK_SIGNING_SECRET);
      if (read !== false) noteCame(body, came);
      return read;
    },
  },

  // Only the owner talks to Lines, by a mention in the Brief's channel. Anyone else there gets a short no, shown to
  // them alone. A mention anywhere else is dropped with no word, since Lines posts in no other channel. No DMs. Before a
  // channel is kept, the owner's claim alone is read, wherever it comes from, and keeps that channel as the Brief's.
  async onAppMention(ctx, message) {
    const channel = briefChannel();
    if (channel === null) console.error("LINES_BRIEF_CHANNEL is not set to a channel's id, so Lines answers no one but the owner's claim.");
    const auth = defaultSlackAuth(message, ctx);
    const env = linesEnv();
    const tell = async (text: string) => {
      if (message.author === undefined) return;
      const thread = message.threadTs !== message.ts ? { thread_ts: message.threadTs } : {};
      const body = { channel: message.channelId, user: message.author.userId, ...thread, text };
      // With no channel kept, eve's door lets nothing out: the claim's answer takes its own, to this channel alone. C12 break 5.
      if (channel === null) await answerTo(message.channelId)(body);
      else await ctx.slack.request("chat.postEphemeral", body);
    };
    // The owner's claim, while the Brief has none: the code the setup page showed, typed after a mention. No turn starts.
    const claim = answerClaim({
      text: message.text,
      principalId: auth?.principalId ?? null,
      isBot: message.author?.isBot !== false,
      channelId: message.channelId,
      briefChannel: channel,
      // A channel set on Vercel always wins over a kept one, so with one set there, even one that is not an id, none is picked.
      mayPick: settingOf(process.env, "LINES_BRIEF_CHANNEL") === undefined,
      owner: env.LINES_OWNER,
      kept: env.LINES_OWNER_CLAIM,
      now: Date.now(),
    });
    if (claim.kind !== "none") {
      if (ctx.edit !== undefined) return null;
      await keepClaim(claim, keepSetting);
      await tell(claim.say);
      return null;
    }
    const answer = answerMention({
      principalId: auth?.principalId ?? null,
      isBot: message.author?.isBot !== false,
      channelId: message.channelId,
      briefChannel: channel,
      owner: env.LINES_OWNER,
    });
    if (answer === "talk" && !asksForBrief(message.text)) return { auth };
    // An edit is not told no again, and does not start a second Brief.
    if (ctx.edit !== undefined) return null;
    if (answer === "no") await tell(ONLY_OWNER_TALKS);
    // A Brief, when the owner asks for one. No model reads the mention.
    if (answer === "talk") await briefOnAsk(({ text, blocks }) => ctx.slack.request("chat.postMessage", { channel, text, blocks }), tell);
    return null;
  },
  onDirectMessage: () => null,

  // Only the owner answers an approval or a question.
  onAnswers: async (ctx) => (mayApply(ctx.defaultAuth.principalId, (await linesEnvFresh("LINES_OWNER")).LINES_OWNER).ok ? { auth: ctx.defaultAuth } : null),

  // A tap on a Brief card, from the owner alone. No model runs.
  async onInteraction(action, ctx) {
    await answerTap(
      {
        actionId: action.actionId,
        value: action.selectedOptionValue ?? action.value,
        messageTs: action.messageTs,
        userId: action.user.id,
        principalId: `slack:${ctx.slack.teamId ?? "unknown"}:${action.user.id}`,
        came: cameAt(action.triggerId),
      },
      { channelId: ctx.slack.channelId, request: (operation, body) => ctx.slack.request(operation, body) },
    );
  },
});

function refuseNoToken(): never {
  throw new Error("SLACK_BOT_TOKEN is not set in Vercel, and the setup page has kept none.");
}
