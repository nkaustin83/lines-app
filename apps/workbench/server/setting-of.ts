// One setting, read. In a file of its own that imports nothing, since a visitor's own page reads by it too, the Brief's Try box, and that
// route may load nothing of the sign-in, of GitHub, or of Slack: agents/brief's try.test.ts holds it. Moved here on Dec 19, as the runs lane found.
/**
 * A Vercel variable counts when it is set to something: blank, or only spaces, is missing. Vercel lets a person save an empty value, and
 * .env.example lists every name with none, so one paste would set them all to nothing. The one place this is said: the orchestrator's order
 * of Dec 19, found by the engine. agents/brief reads by it too. A value comes back as it was set, with any spaces around it.
 */
/**
 * GitHub's numbers for the handles the settings name, as settings.ts keeps them, Dec 20. It is never a Vercel variable, so .env.example has
 * no line for it: settingsEnv gives it from the database alone, and one set on Vercel is not read.
 */
export const NUMBERS = "LINES_HANDLE_NUMBERS";

export const settingOf = (env: Readonly<Record<string, string | undefined>>, name: string): string | undefined => {
  const v = env[name];
  return typeof v === "string" && v.trim() !== "" ? v : undefined;
};
