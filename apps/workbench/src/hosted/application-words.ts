// What Settings, Integrations says of applications, Phase J, by Nate's order of Dec 19, items 7 to 9: each application it can connect, with the one
// block for each way in, and the words of the list. Kept apart from the panel, so a test reads them as the page shows them. The words
// are planning's, from the order, but for the ones the workbench lane added: .lines/review/applications.
import type { Application } from "../../server/agent-routes.ts";

export type Way = "key" | "signed-in";
/** Where an application asks with a key, and where one that signs in does. agent-access.ts's two, held the same by a test. */
export const keyAddress = (origin: string): string => `${origin}/eve/v1/mcp-key`;
export const signInAddress = (origin: string): string => `${origin}/eve/v1/mcp`;
/**
 * The name each block gives its entry in the application's own settings. Two names, since a person who signed in before has `lines`
 * there already: Claude Code refuses a name that is taken, and Codex replaces the entry without a word.
 */
export const ENTRY: Readonly<Record<Way, string>> = { key: "lines-key", "signed-in": "lines" };

const TERMINAL = "Paste it in PowerShell, or in Terminal on a Mac or Linux.";
const BROWSER = `${TERMINAL} It opens Lines in your browser. Sign in as you always do, then press Allow.`;
const plain = (origin: string, key: string): string => `Address: ${keyAddress(origin)}\nHeader: Authorization: Bearer ${key}`;

type Block = { text: string; /** Where it goes, and what to do with it. `code` is shown as typed. */ paste: readonly (string | { code: string })[][] };
export type App = {
  id: string;
  name: string;
  /** What its button says under its name. */
  under: string;
  /** The way shown first. The other, where it has one, is a link under the block. */
  first: Way;
  /** The name already in the box, when it gets a key. */
  called: string;
  key: (origin: string, key: string) => Block;
  signIn?: (origin: string) => Block;
  /** What helps when no ask has come after two minutes, where closing it and opening it again is not it. */
  still?: string;
  /** The words that open a session in it, where a person types to it. */
  session?: string;
  /** What its own sign-in calls it, so another one's ask is not taken for its first. */
  known?: RegExp;
};

/**
 * The applications that have a button, in order. One is added here, by one entry, only after a lane has connected it on a real machine
 * with the very block shown: Nate's order, item 8, "Only what was tried gets a button". The rest are under Something else.
 */
export const APPS: readonly App[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    under: "a key",
    first: "key",
    called: "Claude Code, laptop",
    known: /claude/i,
    session: "Open a new Claude Code session",
    // --header takes more than one value, so it goes last. A semicolon, since Windows PowerShell 5.1 has no &&.
    key: (origin, key) => ({
      text: `claude mcp add --transport http --scope user ${ENTRY.key} ${keyAddress(origin)} --header "Authorization: Bearer ${key}"`,
      paste: [[TERMINAL], [`If it says ${ENTRY.key} already exists, run this first, then paste again: `, { code: `claude mcp remove ${ENTRY.key} --scope user` }]],
    }),
    signIn: (origin) => ({ text: `claude mcp add --transport http --scope user ${ENTRY["signed-in"]} ${signInAddress(origin)}; claude mcp login ${ENTRY["signed-in"]}`, paste: [[BROWSER]] }),
  },
  {
    id: "codex",
    name: "Codex",
    under: "signs in",
    first: "signed-in",
    called: "Codex, laptop",
    known: /codex/i,
    session: "Open a new Codex session",
    // Its own flag for a key wants a variable set first, so the key goes in its settings file, in one block.
    key: (origin, key) => ({
      text: `[mcp_servers.${ENTRY.key}]\nurl = "${keyAddress(origin)}"\nhttp_headers = { "Authorization" = "Bearer ${key}" }`,
      paste: [
        ["Paste it at the end of Codex's settings file, config.toml, and save the file."],
        ["On Windows it is ", { code: "%USERPROFILE%\\.codex\\config.toml" }, ". On a Mac or Linux it is ", { code: "~/.codex/config.toml" }, "."],
        [`If ${ENTRY.key} is in that file already, replace it. Do not add it twice.`],
      ],
    }),
    // Its add signs in by itself, so a login after it would ask for Allow again: tried on Dec 19, on 0.178.0-alpha.5. One from May,
    // 0.130.0-alpha.5, adds the entry, says nothing of a sign-in, and stops. It does take a key.
    signIn: (origin) => ({ text: `codex mcp add ${ENTRY["signed-in"]} --url ${signInAddress(origin)}`, paste: [[BROWSER], ["If Codex does not open your browser, it may be an older one. Update it and paste this again, or press Use a key instead."]] }),
  },
  {
    id: "script",
    name: "A script or a server",
    under: "a key",
    first: "key",
    called: "My script",
    still: "Still nothing. Check that it uses this address, and sends the header with each request. Then ask once more.",
    key: (origin, key) => ({ text: plain(origin, key), paste: [["Give your script this address, and send the header with each request. It is an MCP server over HTTP, with one tool, ask."]] }),
  },
];
/** Any other: the key address and the header, and the sign-in address for one that can only sign in. */
export const OTHER: App = {
  id: "other",
  name: "Something else",
  under: "not tried here yet",
  first: "key",
  called: "My application",
  key: (origin, key) => ({
    text: plain(origin, key),
    paste: [["Add the address to your application as an MCP server, with the header."], ["If it can only sign in, give it this address instead: ", { code: signInAddress(origin) }], ["No one has tried it with Lines yet, so it may not work."]],
  }),
};

/** The name in the box: the application's own, with a number after it when one of this person's is called that already. */
export function calledFor(app: App, taken: readonly string[]): string {
  for (let n = 1; ; n++) {
    const name = n === 1 ? app.called : `${app.called} ${n}`;
    if (!taken.includes(name)) return name;
  }
}

/** What to type, with the entry this block adds named, since a person may have both. The rule is the first one that is on here. */
export const sayThis = (app: App, way: Way, rule: string | null | undefined): string | null => (app.session ? `${app.session} and say: Use ${ENTRY[way]} to ask ${rule ?? "one of its rules"} about this issue: "The export button does nothing."` : null);

const at = (when: string | null): string => (when ? new Date(when).toLocaleString("en", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
const day = (when: string | null): string => (when ? new Date(when).toLocaleDateString("en", { month: "short", day: "numeric" }) : "");
/** The guard's number, server/asks.ts's, held the same by a test. */
export const MOST_A_MINUTE = 60;
/** A cost as small as one ask still reads as one. */
export const money = (usd: number): string => (usd === 0 ? "$0" : `$${usd.toFixed(usd < 0.0001 ? 6 : usd < 1 ? 4 : 2)}`);

/** What a row says under its name, a line each. `began`: the day this Lines began to count asks. Null: it does not count yet, so nothing is said of asks. */
export function factsOf(a: Application, began: string | null): string[] {
  if (a.ended) return [`Disconnected by the owner, ${at(a.ended)}. It can no longer ask. To connect it again, press Connect an application and make a new key.`];
  const who = a.by ?? "You";
  if (a.reads) return [[`${who} allowed it ${at(a.since)}.`, a.from ? `Named by ${a.from}.` : "", a.elsewhere ? `Its sign-in goes to ${(a.sentTo ?? []).join(", ")}, not this computer.` : ""].filter(Boolean).join(" "), READS];
  const made = a.way === "key" ? `A key. ${who} made it ${at(a.since)}.` : [`${who} signed it in ${at(a.since)}.`, a.from ? `Named by ${a.from}.` : "", a.elsewhere ? `Its sign-in goes to ${(a.sentTo ?? []).join(", ")}, not this computer.` : ""].filter(Boolean).join(" ");
  const asked = () => {
    if (!a.last) return a.early ? `Lines began to count asks on ${day(began)}. None since then.` : "It has not asked yet.";
    const many = `${a.asks} ${a.asks === 1 ? "ask" : "asks"}${a.early ? ` since ${day(began)}` : ""}`;
    const last = `Last asked ${a.last.rule ?? "for a rule that is not on"}, ${at(a.last.at)}.`;
    if (a.unsaid === a.asks) return `${last} ${many}. ${a.asks === 1 ? "It did not say what it cost." : "None of them said what it cost."}`;
    const unsaid = a.unsaid === 0 ? "" : a.unsaid === 1 ? " One of them did not say what it cost, so it is not in that sum." : ` ${a.unsaid} of them did not say what they cost, so they are not in that sum.`;
    return `${last} ${many}, ${money(a.spent)}.${unsaid}`;
  };
  if (began === null) return [made];
  return [made, asked(), ...(a.stopped ? [`Stopped at ${MOST_A_MINUTE} asks a minute, ${at(a.stopped)}.`] : [])];
}

/** What is asked before one is disconnected. One of another person's, which only the owner sees, names them, and says what they will see. */
export function endsWith(a: Application): string {
  const next = a.reads ? "read" : "ask";
  if (!a.by) return `If you disconnect it, its next ${next} is refused.`;
  const told = a.way === "key" ? "They will see that you disconnected it, and they can connect again" : "Lines does not tell them, and they can connect it again";
  return `This one is ${a.by}'s. If you disconnect it, its next ${next} is refused. ${told} unless you take them off this Lines.`;
}

export const ABOUT = "What may ask your signed rules, or read this Lines. Each ask spends the owner's AI Gateway, and each answer says what it cost. Reading spends none of it.";
/** One that only reads, in its row. */
export const READS = "It only reads. It cannot ask a rule, give a yes, or change anything. It asks you again each time it connects anew, such as on another computer. Disconnect ends it on all of them.";
export const NONE = "Nothing is connected.";
/** No rule is on, so there is nothing to ask. Only the owner can sign one. */
export const nothingOn = (owner: boolean): string => `No rule is signed and on yet, so an application would have nothing to ask. ${owner ? "Sign one on the Rules page first." : "This Lines' owner signs one first."}`;
export const LEAVING = "This key is shown only now. If you leave, it stays in your list, but you cannot see it again. If you have not pasted it yet, disconnect it there and make another.";
/** Said when the page was left some other way, and come back to. */
export const leftWith = (name: string): string => `You left while the key for ${name} was shown. If you had not pasted it yet, disconnect it here and make another.`;
export const WAITS = "Waiting for its first ask.";
export const STILL = "Still nothing. Close your application and open it again, since some read their servers only as they start. Then ask once more.";
export const connected = (rule: string | null): string => (rule ? `It asked ${rule}.` : "It asked for a rule that is not on here, so nothing was decided.");
export const NOT_COPIED = "Your browser would not copy it. Select the block and copy it yourself.";
