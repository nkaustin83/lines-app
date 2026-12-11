// The two steps either side of the wait: what to ask, and what to do with the answer.
import type { Card } from "./card";

export async function prepare(about: string, title: string, body: string): Promise<Card | null> {
  "use step";
  const { cardFor } = await import("./rule");
  return cardFor(about, title, body);
}

/** Hands the pick to the agent's own code. */
export async function act(about: string, pick: string): Promise<void> {
  "use step";
  const { default: extension } = await import("../extension");
  await extension.config.act({ about, pick });
}
