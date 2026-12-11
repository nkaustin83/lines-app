// Where this runs. Real Slack, the real sandbox, and the real database open only in the production deployment, and
// never in a spike. No eve import, so a test can hold it.
export type Env = Readonly<Record<string, string | undefined>>;

/** Why nothing real may be reached from here, or null when it may. */
export function whyNotReal(env: Env): string | null {
  if (env.LINES_SPIKE !== undefined && env.LINES_SPIKE !== "") return "this is a spike.";
  if (env.LINES_DECISION_MODEL === "mock") return "the decision model is a mock.";
  if (env.VERCEL_ENV !== "production") return "this is not the production deployment.";
  return null;
}

/** The admin's own time zone, such as America/Chicago. UTC until it is set. */
export function zone(env: Env = process.env): string {
  return env.LINES_ZONE || "UTC";
}
