// Spike only: a scripted decision model, its test line, and synthetic issues.
// None of this runs unless LINES_DECISION_MODEL=mock. Remove with the spike route in step 3.
import { questionFingerprint, type Job, type Line } from "@eve-lines/lane";
import type { Experimental_DecisionModel as DecisionModel } from "ai";

export const MOCK_MODEL_ID = "mock/decision-1";

/**
 * A test line, signed "test-fixture", and never by anyone. Only a spike uses one, and the one door lets nothing out of
 * a spike.
 */
export function spikeLine(job: Job, model: string): Line {
  return {
    job: job.id,
    model,
    file: 0.85,
    call: 0.6,
    zeroDataRetention: true,
    signedBy: "test-fixture",
    signedAt: "2026-12-07T00:00:00.000Z",
    evidence: {
      model,
      questionFingerprint: questionFingerprint(job),
      cases: 745,
      rightRate: 1,
      aboveCall: { cases: 400, right: 400 },
      aboveFile: { cases: 100, right: 100 },
      askedWith: [],
      report: "spike/run-proofs.mjs",
      measuredAt: "2026-12-07T00:00:00.000Z",
    },
  };
}

export async function mockDecisionModel(): Promise<DecisionModel> {
  const { Experimental_DecisionMockModelV4 } = await import("ai/test");
  return new Experimental_DecisionMockModelV4({
    provider: "mock",
    modelId: MOCK_MODEL_ID,
    supportedQuestionTypes: ["choice", "score", "boolean"],
    doDecide: async ({ state, questions }) => {
      const text = JSON.stringify(state).toLowerCase();
      const pick = questions.pick;
      const asked = pick?.type === "choice" ? Object.keys(pick.criteria) : [];
      // Any rule but a bug-or-enhancement one: its first option, unsure, so the spike shows its card with a short list.
      if (!["bug", "enhancement", "registry-request"].every((option) => asked.includes(option))) {
        const [first] = asked;
        const probabilities = Object.fromEntries(asked.map((option) => [option, option === first ? 0.41 : 0.59 / (asked.length - 1)]));
        return { answers: { pick: { type: "choice", choice: first, probabilities } }, usage: { inputTokens: 120, outputTokens: 0 }, warnings: [], response: { modelId: MOCK_MODEL_ID } };
      }
      const [choice, probability] = text.includes("crash")
        ? ["bug", 0.93]
        : text.includes("theme")
          ? ["enhancement", 0.66]
          : ["registry-request", 0.41];
      const rest = (1 - probability) / (asked.length - 1);
      const probabilities = Object.fromEntries(
        asked.map((option) => [option, option === choice ? probability : rest]),
      );
      return {
        answers: { pick: { type: "choice", choice, probabilities } },
        usage: { inputTokens: 120, outputTokens: 0 },
        warnings: [],
        response: { modelId: MOCK_MODEL_ID },
      };
    },
  });
}

/** A repo that is not there. The one door refuses it, so no spike can touch a real issue. */
export const SPIKE_REPO = "made-up/sandbox";

/** Synthetic issues for the spike, written for this test. No person's words. */
export const spikeIssues = [
  {
    subject: "made-up/sandbox#1",
    title: "Dev server crash on start after upgrade",
    body: "After the upgrade the dev server exits before it prints the ready line.",
  },
  {
    subject: "made-up/sandbox#2",
    title: "A dark theme for the terminal UI",
    body: "It would help to have a dark theme option in the terminal UI.",
  },
  {
    subject: "made-up/sandbox#3",
    title: "Schedules guide",
    body: "One step in the schedules guide reads oddly.",
  },
] as const;
