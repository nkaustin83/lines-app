import assert from "node:assert/strict";
import { test } from "node:test";

import { answerMention, mayApply } from "../agent/lib/owner.ts";

const OWNER = "slack:T0LINES:U0NATE";

test("the owner may apply", () => {
  assert.deepEqual(mayApply(OWNER, OWNER), { ok: true });
});

test("anyone else's tap applies nothing and says why", () => {
  const v = mayApply("slack:T0LINES:U0OTHER", OWNER);
  assert.equal(v.ok, false);
  assert.match(!v.ok ? v.why : "", /Only the owner/);
});

test("the same user in another workspace is someone else", () => {
  assert.equal(mayApply("slack:T0OTHER:U0NATE", OWNER).ok, false);
});

test("with no owner set, nobody may apply", () => {
  assert.equal(mayApply(OWNER, undefined).ok, false);
  assert.equal(mayApply(OWNER, "").ok, false);
  assert.equal(mayApply(OWNER, "nate").ok, false);
});

test("only the owner talks to Lines, by a mention in the Brief's channel; anyone else there gets a short no", () => {
  const mention = { principalId: OWNER, isBot: false, channelId: "C0LINESBRIEF", briefChannel: "C0LINESBRIEF", owner: OWNER };
  assert.equal(answerMention(mention), "talk");
  assert.equal(answerMention({ ...mention, principalId: "slack:T0LINES:U0OTHER" }), "no", "someone else");
  assert.equal(answerMention({ ...mention, owner: undefined }), "no", "no owner set");
  assert.equal(answerMention({ ...mention, channelId: "C0OTHERPLACE" }), "silence", "the owner, in another channel");
  assert.equal(answerMention({ ...mention, briefChannel: null }), "silence", "no channel set");
  assert.equal(answerMention({ ...mention, channelId: "D0NATE" }), "silence", "the owner, in a direct message");
  assert.equal(answerMention({ ...mention, principalId: "slack:T0LINES:U0OTHER", channelId: "C0OTHERPLACE" }), "silence");
  assert.equal(answerMention({ ...mention, isBot: true }), "silence", "a bot, so two bots never answer each other");
  assert.equal(answerMention({ ...mention, principalId: null }), "silence");
});
