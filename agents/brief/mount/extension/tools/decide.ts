import { defineWorkflowTool } from "eve/tools";
import { z } from "zod";

import { NONE } from "../lib/card";
import { act, prepare } from "../lib/run";

// The agent's own model hands over what the thing says, and hears only whether it was done. It never sees the options,
// never picks one, and never carries one.
export default defineWorkflowTool({
  description:
    "Decide one fixed choice about one thing, by a rule its owner wrote. It asks a person, then acts. Pass the thing exactly as you were given it. It does not tell you what was chosen. Never guess it.",
  inputSchema: z.object({
    about: z.string().min(1).max(200).describe("What it is about, such as owner/repo#12."),
    title: z.string().min(1).max(300),
    body: z.string().max(20_000),
  }),
  async execute({ about, title, body }, ctx) {
    "use workflow";
    const card = await prepare(about, title, body);
    if (card === null) return { done: false, why: "This rule has nothing to ask." };

    const answer = await ctx.ask({
      prompt: card.prompt,
      display: "select",
      options: card.options.map((option) => ({ ...option })),
      ...(card.lead === null ? {} : { initialOptionId: card.lead }),
    });
    if (answer.status !== "answered") return { done: false, why: "Nobody could be asked." };
    const pick = card.options.find((option) => option.id === answer.optionId)?.id;
    if (pick === undefined || pick === NONE) return { done: false, why: "The person picked none of the options." };

    await act(about, pick);
    return { done: true };
  },
});
