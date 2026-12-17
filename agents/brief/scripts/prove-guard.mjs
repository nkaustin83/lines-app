// The guard, shown. Runs the real `eve dev` with made-up secrets, and
// shows that nothing gets out. Every call beyond this machine is written down and stopped, so nothing can leave even
// if the guard fails. It reads no env file.
//
//   node agents/brief/scripts/prove-guard.mjs
import { spawnSync } from "node:child_process";
import { join } from "node:path";

import { BRIEF_CHANNEL, check, finish, OUTSIDE, OWNER, reached, sendSigned, standInSlack, TEAM, until, wait, watcher, withEve, work } from "./harness.mjs";

const slack = await standInSlack();

try {
  // The watcher itself: it must see a call to Slack, or the rest proves nothing.
  const probe = join(work, "probe.txt");
  spawnSync(process.execPath, ["-e", "fetch('https://slack.com/api/auth.test').catch(() => {})"], { env: { ...process.env, NODE_OPTIONS: watcher, WATCH_FILE: probe } });
  check("The watcher sees a call to Slack, and stops it", reached(probe).includes("slack.com"), reached(probe).join(", "));

  console.log("\nA spike, with made-up secrets and no stand-in Slack:");
  await withEve("spike", {}, async ({ base, log, out }) => {
    const r = await fetch(`${base}/eve/v1/dev/schedules/morning-brief`, { method: "POST" });
    const said = `${await r.text()}\n${log()}`;
    await until(() => /Lines refused/.test(log()), 5000);
    check("The morning schedule ran, and the door refused its post", /Lines refused to reach outside: this is a spike/.test(`${said}\n${log()}`), `HTTP ${r.status}`);
    const bad = out().filter((h) => OUTSIDE.test(h));
    check("Nothing tried to reach Slack or GitHub", bad.length === 0, bad.join(", ") || `beyond this machine it tried: ${out().join(", ") || "nothing"}`);
  });

  console.log("\nWho may talk to Lines, on a stand-in Slack:");
  await withEve("chat", { SLACK_API_BASE_URL: slack.url }, async ({ base, out, tries }) => {
    let n = 0;
    await wait(8000); // eve's dev server calls the gateway as it starts: let that pass, so a turn's own calls stand out.
    const send = async (event) => {
      n += 1;
      const at = `1765000${String(n).padStart(3, "0")}.000100`;
      const body = JSON.stringify({
        type: "event_callback", team_id: TEAM, api_app_id: "A0MADEUP", event_id: `Ev${n}`, event_time: 1765000000 + n,
        authorizations: [{ team_id: TEAM, user_id: "U0BOT", is_bot: true }],
        event: { ts: at, event_ts: at, team: TEAM, ...event },
      });
      const before = slack.calls.length;
      const triesBefore = tries();
      const r = await sendSigned(base, body, "application/json");
      return { status: r.status, calls: () => slack.calls.slice(before), turned: () => tries() > triesBefore || slack.calls.slice(before).some((c) => c.method === "chat.postMessage") };
    };
    const mention = (user, channel) => send({ type: "app_mention", user, channel, channel_type: "channel", text: "<@U0BOT> apply something" });
    const posts = (calls) => calls.filter((c) => c.method.startsWith("chat."));
    // A turn shows as a new call to the model's gateway, which the watcher stops, or as a post by the agent.

    const stranger = await mention("U0OTHER", BRIEF_CHANNEL);
    await until(() => posts(stranger.calls()).length > 0, 5000);
    await wait(4000);
    const told = posts(stranger.calls());
    check("Someone else mentions Lines in the Brief's channel: a short no, to them alone", told.length === 1 && told[0].method === "chat.postEphemeral" && told[0].body.user === "U0OTHER" && told[0].body.text.startsWith("Only the owner can talk"), told.map((c) => `${c.method}: ${c.body.text}`).join(", ") || "no post");
    check("and no turn starts", !stranger.turned());

    for (const [what, go] of [
      ["Someone else mentions Lines in another channel", () => mention("U0OTHER", "C0OTHERPLACE")],
      ["The owner mentions Lines in another channel", () => mention(OWNER, "C0OTHERPLACE")],
      ["The owner sends Lines a DM", () => send({ type: "message", user: OWNER, channel: "D0OWNER", channel_type: "im", text: "hello" })],
      ["Someone else sends Lines a DM", () => send({ type: "message", user: "U0OTHER", channel: "D0OTHER", channel_type: "im", text: "hello" })],
    ]) {
      const got = await go();
      await wait(4000);
      check(`${what}: nothing is posted, and no turn starts`, got.status === 200 && posts(got.calls()).length === 0 && !got.turned(), posts(got.calls()).map((c) => c.method).join(", "));
    }

    const mine = await mention(OWNER, BRIEF_CHANNEL);
    check("The owner mentions Lines in the Brief's channel: a turn starts", await until(() => mine.turned(), 30_000));
    const bad = out().filter((h) => OUTSIDE.test(h));
    check("Nothing tried to reach Slack or GitHub", bad.length === 0, bad.join(", "));
  });
} catch (error) {
  console.error(error);
  check("The proof finished", false);
} finally {
  slack.close();
  finish();
}
