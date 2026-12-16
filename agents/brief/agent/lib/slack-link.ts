// The link that makes Lines' Slack app, filled in with the app's own address. `lines setup` prints it on a laptop, by
// scripts/slack-setup.mjs, and the setup page shows it, Nate's order of Dec 16, Phase D, D5. A link a person opens: Lines
// itself calls nothing here. No eve import, so a test can hold it.
import MANIFEST from "../../slack-manifest.json" with { type: "json" };

/** The address Slack calls, as https and a host alone. Null when it is not one Slack could reach. */
export function addressOf(text: unknown): string | null {
  const typed = String(text ?? "").trim();
  const url = URL.parse(/^[a-z]+:\/\//i.test(typed) ? typed : `https://${typed}`);
  if (url === null || url.protocol !== "https:" || url.username !== "" || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(url.hostname)) return null;
  return url.origin;
}

/** The Slack app, filled in with your address: what it may read, what it may do, and where Slack sends a tap. */
export function slackManifest(address: string): typeof MANIFEST {
  const origin = addressOf(address);
  if (origin === null) throw new Error("Lines' address must be one Slack can reach, such as https://lines.example.com.");
  const manifest = structuredClone(MANIFEST);
  const door = `${origin}/eve/v1/slack`;
  manifest.settings.event_subscriptions.request_url = door;
  manifest.settings.interactivity.request_url = door;
  return manifest;
}

/** Slack's own link to make an app, with the manifest in it. */
export function createLink(address: string): string {
  return `https://api.slack.com/apps?new_app=1&manifest_json=${encodeURIComponent(JSON.stringify(slackManifest(address)))}`;
}
