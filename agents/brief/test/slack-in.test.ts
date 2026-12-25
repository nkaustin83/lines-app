// D5: Slack's keys kept sealed by the setup page. The check that Slack sent a request, done here from the kept secret, and
// the owner's claim by a code.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import "./agent-imports.ts";
const { answerClaim, cameAt, claimOf, codeHash, keepClaim, noteCame, SAY_ENDED, SAY_LAST, SAY_NONE, SAY_OWNER, SAY_OWNER_HERE, SAY_WRONG, SKEW_SECONDS, typingOnceKept, verifySlack } = await import("../agent/lib/slack-in.ts");

const SECRET = ["made", "up", "signing", "secret"].join("-");
const NOW = Date.parse("2026-12-16T22:00:00.000Z");
const signed = (body: string, at = Math.floor(NOW / 1000), secret = SECRET) =>
  new Headers({ "x-slack-request-timestamp": String(at), "x-slack-signature": `v0=${createHmac("sha256", secret).update(`v0:${at}:${body}`).digest("hex")}` });

test("a request Slack signed is let in, and its body given to eve whole", () => {
  const body = JSON.stringify({ type: "event_callback", event: { type: "app_mention", text: "<@U0LINES> brief" } });
  assert.equal(verifySlack(signed(body), body, SECRET, NOW), body);
  // Slack's own example, from its guide to verifying requests.
  const slack = "token=xyzz0WbapA4vBCDEFasx0q6G&team_id=T1DC2JH3J&team_domain=testteamnow&channel_id=G8PSS9T3V&channel_name=foobar&user_id=U2CERLKJA&user_name=roadrunner&command=%2Fwebhook-collect&text=&response_url=https%3A%2F%2Fhooks.slack.com%2Fcommands%2FT1DC2JH3J%2F397700885554%2F96rGlfmibIGlgcZRskXaIFfN&trigger_id=398738663015.47445629121.803a0bc887a14d10d2c447fce8b6703c";
  const headers = new Headers({ "x-slack-request-timestamp": "1531420618", "x-slack-signature": "v0=a2114d57b48eac39b9ad189dd8316235a7b4a8d21a10bd27519666489c69b503" });
  assert.equal(verifySlack(headers, slack, "8f742231b10e8888abcd99yyyzzz85a5", 1531420618_000), slack);
});

test("when a press reached Lines is known by the id Slack gives it, for the last hundred, and anything else came now", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  const body = (id: string) => new URLSearchParams({ payload: JSON.stringify({ type: "block_actions", trigger_id: id, actions: [{ value: 'said "trigger_id":"another"' }] }) }).toString();
  noteCame(body("1.2.first"), NOW - 10_000);
  assert.deepEqual([cameAt("1.2.first"), cameAt("another"), cameAt(undefined)], [NOW - 10_000, NOW, NOW]);
  // A mention, which holds no press.
  for (const other of [JSON.stringify({ type: "event_callback", trigger_id: "1.2.mention" }), "", "payload=%7B"]) noteCame(other, NOW - 10_000);
  assert.deepEqual([cameAt("1.2.mention"), cameAt("")], [NOW, NOW]);
  for (let n = 0; n < 100; n += 1) noteCame(body(`later.${n}`), NOW - n);
  assert.deepEqual([cameAt("1.2.first"), cameAt("later.0"), cameAt("later.99")], [NOW, NOW, NOW - 99]);
  noteCame(body("one.more"), NOW - 5);
  assert.deepEqual([cameAt("later.0"), cameAt("later.1"), cameAt("one.more")], [NOW, NOW - 1, NOW - 5]);
  // eve hands both on by itself, so the channel is read for it, as below. The time is taken before the settings are read.
  const channel = readFileSync(new URL("../agent/channels/slack.ts", import.meta.url), "utf8");
  assert.match(channel, /const came = Date\.now\(\);\s+const read = verifySlack\([\s\S]+?if \(read !== false\) noteCame\(body, came\);/);
  assert.match(channel, /came: cameAt\(action\.triggerId\)/);
});

test("anything else is refused: a wrong secret, a changed body, an old or future time, no secret, and a made-up header", () => {
  const body = '{"type":"event_callback"}';
  assert.equal(verifySlack(signed(body, undefined, "another-secret"), body, SECRET, NOW), false);
  assert.equal(verifySlack(signed(body), `${body} `, SECRET, NOW), false);
  assert.equal(verifySlack(signed(body, Math.floor(NOW / 1000) - SKEW_SECONDS - 1), body, SECRET, NOW), false);
  assert.equal(verifySlack(signed(body, Math.floor(NOW / 1000) + SKEW_SECONDS + 1), body, SECRET, NOW), false);
  assert.equal(verifySlack(signed(body, Math.floor(NOW / 1000) - SKEW_SECONDS), body, SECRET, NOW), body, "at the edge, still in");
  for (const none of [undefined, ""]) assert.equal(verifySlack(signed(body), body, none, NOW), false);
  assert.equal(verifySlack(new Headers(), body, SECRET, NOW), false);
  const bad = signed(body);
  bad.set("x-slack-signature", `v1=${bad.get("x-slack-signature")!.slice(3)}`);
  assert.equal(verifySlack(bad, body, SECRET, NOW), false);
  bad.set("x-slack-signature", "v0=00");
  assert.equal(verifySlack(bad, body, SECRET, NOW), false, "a short one, which a plain compare of lengths would throw on");
});

const CODE = "042917";
const kept = (over: Record<string, unknown> = {}) => JSON.stringify({ hash: codeHash(CODE), until: new Date(NOW + 30 * 60_000).toISOString(), ...over });
const mention = (over: Partial<Parameters<typeof answerClaim>[0]> = {}) =>
  answerClaim({ text: `<@U0LINES> ${CODE}`, principalId: "slack:T0MADE:U0FIRST", isBot: false, channelId: "C0BRIEFLINES", briefChannel: "C0BRIEFLINES", mayPick: false, owner: undefined, kept: kept(), now: NOW, ...over });

test("the code the setup page kept makes the person who types it the owner, and ends the claim", () => {
  // The hash as the page writes it: SHA-256 over the 6 digits, base64url, no padding.
  assert.match(codeHash(CODE), /^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(mention(), { kind: "owner", owner: "slack:T0MADE:U0FIRST", channel: null, keep: "", say: SAY_OWNER });
  assert.deepEqual(mention({ text: `<@U0LINES|lines>   ${CODE} ` }).kind, "owner");
});

test("a wrong code counts, and the third ends the claim", () => {
  const first = mention({ text: "<@U0LINES> 111111" });
  assert.equal(first.kind, "refused");
  assert.equal(first.kind === "refused" && first.say, SAY_WRONG);
  assert.deepEqual(claimOf(first.kind === "refused" ? first.keep! : ""), { hash: codeHash(CODE), until: JSON.parse(kept()).until, tries: 1 });
  const second = mention({ text: "<@U0LINES> 222222", kept: kept({ tries: 1 }) });
  assert.equal(second.kind === "refused" && claimOf(second.keep!)?.tries, 2);
  assert.deepEqual(mention({ text: "<@U0LINES> 333333", kept: kept({ tries: 2 }) }), { kind: "refused", keep: "", say: SAY_LAST });
  // The right code after three wrong ones does nothing.
  assert.deepEqual(mention({ kept: kept({ tries: 3 }) }), { kind: "refused", keep: "", say: SAY_ENDED });
});

test("an ended claim, an ended time, or none at all makes no owner", () => {
  assert.deepEqual(mention({ kept: kept({ until: new Date(NOW).toISOString() }) }), { kind: "refused", keep: "", say: SAY_ENDED });
  assert.deepEqual(mention({ kept: "" }), { kind: "refused", keep: null, say: SAY_NONE });
  assert.deepEqual(mention({ kept: undefined }), { kind: "refused", keep: null, say: SAY_NONE });
  for (const odd of ["{", '{"hash":"short","until":"2027-01-01T00:00:00Z"}', JSON.stringify({ hash: codeHash(CODE), until: "soon" }), kept({ tries: -1 })]) {
    assert.deepEqual(mention({ kept: odd }), { kind: "refused", keep: null, say: SAY_ENDED }, odd);
  }
});

test("only a person's code alone, in the Brief's channel, while it has no owner, is read as a claim", () => {
  for (const over of [
    { owner: "slack:T0MADE:U0OWNER" },
    { isBot: true },
    { principalId: null },
    { channelId: "C0OTHERPLACE" },
    { briefChannel: null },
    { briefChannel: null, mayPick: true, channelId: "D0DIRECT" },
    { briefChannel: null, mayPick: true, isBot: true },
    { principalId: "github:someone" },
    { text: `<@U0LINES> my code is ${CODE}` },
    { text: `<@U0LINES> ${CODE}7` },
    { text: "<@U0LINES> brief" },
  ]) assert.deepEqual(mention(over), { kind: "none" }, JSON.stringify(over));
});

// C12, the orchestrator's order of Dec 16: with no channel kept, the owner's claim picks the Brief's channel, the one it came
// from, so the setup page needs no channel picker.
test("with no channel kept, the claim is taken where it was typed, and keeps that channel and the owner", async () => {
  const here = mention({ briefChannel: null, mayPick: true, channelId: "C0ANYWHERE" });
  assert.deepEqual(here, { kind: "owner", owner: "slack:T0MADE:U0FIRST", channel: "C0ANYWHERE", keep: "", say: SAY_OWNER_HERE });
  assert.match(SAY_OWNER_HERE, /owner\. The Brief posts in this channel\./);
  assert.equal(mention({ briefChannel: null, mayPick: true, channelId: "G0PRIVATE" }).kind, "owner", "a private channel");
  const saved: [string, string][] = [];
  await keepClaim(here, async (name, value) => void saved.push([name, value]));
  assert.deepEqual(saved, [["LINES_BRIEF_CHANNEL", "C0ANYWHERE"], ["LINES_OWNER", "slack:T0MADE:U0FIRST"], ["LINES_OWNER_CLAIM", ""]]);
});

test("with a channel kept, as Nate's copy keeps it on Vercel, the claim is taken there alone, and no channel is kept", async () => {
  for (const mayPick of [true, false]) {
    assert.deepEqual(mention({ mayPick, channelId: "C0OTHERPLACE" }), { kind: "none" }, "another channel");
    const there = mention({ mayPick });
    assert.deepEqual(there, { kind: "owner", owner: "slack:T0MADE:U0FIRST", channel: null, keep: "", say: SAY_OWNER });
    const saved: string[] = [];
    await keepClaim(there, async (name) => void saved.push(name));
    assert.deepEqual(saved, ["LINES_OWNER", "LINES_OWNER_CLAIM"]);
  }
  // One set on Vercel that is not an id: no channel, and none picked over it, since Vercel's would still win.
  assert.deepEqual(mention({ briefChannel: null, mayPick: false, channelId: "C0ANYWHERE" }), { kind: "none" });
});

test("a wrong code with no channel kept counts, keeps no channel, and the third ends it, as anywhere", async () => {
  const wrong = mention({ briefChannel: null, mayPick: true, channelId: "C0ANYWHERE", text: "<@U0LINES> 111111" });
  assert.equal(wrong.kind === "refused" && wrong.say, SAY_WRONG);
  const saved: string[] = [];
  await keepClaim(wrong, async (name) => void saved.push(name));
  assert.deepEqual(saved, ["LINES_OWNER_CLAIM"]);
  assert.deepEqual(mention({ briefChannel: null, mayPick: true, channelId: "C0ANYWHERE", text: "<@U0LINES> 333333", kept: kept({ tries: 2 }) }), { kind: "refused", keep: "", say: SAY_LAST });
  assert.deepEqual(mention({ briefChannel: null, mayPick: true, channelId: "C0ANYWHERE", kept: kept({ until: new Date(NOW).toISOString() }) }), { kind: "refused", keep: "", say: SAY_ENDED });
});

test("a save that fails part way keeps no owner without the claim's channel, and the claim stands", async () => {
  const here = mention({ briefChannel: null, mayPick: true, channelId: "C0ANYWHERE" });
  const saved: string[] = [];
  await assert.rejects(keepClaim(here, async (name) => {
    if (name === "LINES_BRIEF_CHANNEL") throw new Error("no database");
    saved.push(name);
  }));
  assert.deepEqual(saved, []);
});

// After the proof, Dec 17: eve's "Thinking..." before a channel is kept was refused by the door and logged in break 5's words.
test("eve's Thinking... shows only once a channel is kept, so no refusal is logged before", async () => {
  let shown = 0;
  const next = async () => void (shown += 1);
  await typingOnceKept(() => null)({}, {}, next);
  assert.equal(shown, 0, "no channel: no call");
  await typingOnceKept(() => "C0BRIEFLINES")({}, {}, next);
  assert.equal(shown, 1, "a channel: eve's own, once");
  assert.match(readFileSync(new URL("../agent/channels/slack.ts", import.meta.url), "utf8"), /renderers: \[\{ received: typingOnceKept\(\(\) => briefChannel\(\)\) \}\]/);
});
