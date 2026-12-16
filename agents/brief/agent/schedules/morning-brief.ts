import { defineSchedule } from "eve/schedules";

import { briefChannel, slackFetch } from "../lib/outside";
import { morningSaid, postBrief } from "../lib/post";
import { zone } from "../lib/where";

// The morning Brief: it reads, decides, bands, files the sure ones as the app, and posts the cards, with no
// generative model. It never calls `to(...).send(...)`, so no agent turn starts.
export default defineSchedule({
  // 8:00 a.m., Monday to Friday, in the admin's own time zone: LINES_ZONE, such as America/Chicago, or UTC. eve fixes a
  // schedule's time when it builds, so a new zone takes a new deploy. A zone that is not one fails the build.
  cron: "0 8 * * 1-5",
  timezone: zone(),
  async run() {
    // Off until the admin sets LINES_MORNING to 1.
    if (process.env.LINES_SPIKE !== "1" && process.env.LINES_MORNING !== "1") {
      console.log("The morning Brief is off. Set LINES_MORNING to 1 to turn it on.");
      return;
    }
    const channel = briefChannel();
    const botToken = process.env.SLACK_BOT_TOKEN;
    if (channel === null || !botToken) throw new Error("Set LINES_BRIEF_CHANNEL to a channel's id, and SLACK_BOT_TOKEN.");
    const { callSlackApi } = await import("eve/channels/slack");
    const held = await postBrief(({ text, blocks }) =>
      callSlackApi({ api: { fetch: slackFetch() }, botToken, operation: "chat.postMessage", body: { channel, text, blocks: JSON.stringify(blocks) } }),
    );
    // One line on a good run, so the logs show it ran: counts alone, never an issue's number or title, nor a name.
    console.log(morningSaid(held));
  },
});
