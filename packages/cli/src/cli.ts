// The lines command. Each yes is the owner's, given by typing the rule's name: nothing here gives one for them, and no flag
// skips it.
import { parseArgs } from "node:util";

import { brief, except, init, newRule, runsIn, sign, status, yes } from "./rules.ts";
import { cases, models, race } from "./race.ts";
import { setup } from "./setup.ts";
import { connectCommand } from "./connect.ts";
import { wall } from "./wall.ts";
import { watch } from "./watch.ts";

/** What the command needs of the place it runs in, so a test can hold it. */
export interface Io {
  /** The folder Lines is in. */
  readonly root: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  say(line: string): void;
  /** True when a person is at a keyboard. A yes is theirs to type, so nothing piped in gives one. */
  readonly person: boolean;
  /** True when what is said goes to a terminal, so a screen can be drawn there. A pipe, a file, or an agent gets words. */
  readonly screen?: boolean;
  /** Asks the person, and returns what they typed, or null when no one is there to. A hidden answer is never shown. */
  ask(question: string, how?: { readonly hidden?: boolean }): Promise<string | null>;
  readonly now: () => Date;
  /** For a test, in place of fetch. */
  readonly send?: typeof fetch;
}

/** Said to the person in plain words, with nothing done. */
export class Stop extends Error {
  override readonly name = "Stop";
}

export const HELP = `lines: decision rules, raced on your cases, signed by you.

Start
  lines init                      Say who owns this copy. Only their yes counts.
  lines setup [--dry-run]         Set up your Slack, your repo, and your keys.
  lines status                    Your rules, and what each may do.

A rule
  lines new <rule>                Write one: a Sort, a Flag, or a Rate. It is a draft.
  lines runs <rule> <brief|asked>
                                  Where it runs: in the Brief, on new GitHub issues, or only when asked.
  lines accept <rule>             Say yes to its words. It asks from now on.
  lines undo <rule>               Back to a draft.
  lines off <rule>, on <rule>     Pause it, and bring it back.
  lines delete <rule>             Take it out. Your yes and this stay on record.

Its lines
  lines cases                     Your files of cases, and how many each rule has.
  lines cases from <owner/repo>   A repo's closed issues, by the labels that match a rule's options.
  lines cases taps                What you tapped in the Brief.
  lines models                    The decision models, what each costs, and which keep what they are sent.
  lines race <rule> --cases <file> --models <id,id>
                                  What a race would cost. Add --go --cap <dollars> to run it.
  lines race <rule> --same-as <rule> --models <id,id>
                                  The same, on the very cases another rule was last raced on, side by side.
  lines wall [--made-up]          The terminal app, four screens. 1, the pit wall: your rules by today's asks, and each ask
                                  as it lands. 2, Sign: what waits for your yes, and the page where you give it. 3, the
                                  last Brief. 4, Connect: what lets a coding agent here ask your rules. No key gives a yes.
                                  It reads the database at DATABASE_URL, or with c your Lines on the web, once you press
                                  Allow there. Add --made-up for a day that ships with Lines, --look paper or night, and
                                  --still for less motion.
  lines watch [<rule>]            Watch its last race again, drawn in your terminal. No model is called. With no rule, a
                                  made-up race. Add --look paper, or --look night, and --still for less motion. It is
                                  drawn in braille's dots. B switches to squares as it runs, and --blocks starts there.
                                  Squares are half-blocks in two colours and octants, so they need a font with octants.
                                  Lines Grid Mono, in packages/watch/fonts, draws the dots and the squares. The README
                                  says how to install it, and which sizes to use. If you see boxes, press B again.
                                  --braille, the dots, is the default now, and is still taken.
  lines watch --check-font        Shows how this terminal's font draws the dots and the squares. No race is started.
  lines except <rule> --model <id>
                                  Let a model that keeps what it is sent race it, on public or made-up cases only.
  lines sign <rule> [--model <id>]
                                  Sign the lines its last race proposes. Then it files and suggests.
                                  A Flag has lines for yes and for no. Add --side yes, or --side no, to sign one.
  lines reopen <rule>             Open a file line that shut when you took back too many.

The Brief
  lines brief [--check]           Write the Brief's list of rules again from rules/.

Every yes is yours: you type the rule's name. Add --commit to put it in git too.`;

const OPTIONS = {
  help: { type: "boolean", short: "h" },
  owner: { type: "string" },
  "dry-run": { type: "boolean" },
  address: { type: "string" },
  commit: { type: "boolean" },
  cases: { type: "string" },
  "same-as": { type: "string" },
  side: { type: "string" },
  models: { type: "string" },
  model: { type: "string" },
  race: { type: "string" },
  go: { type: "boolean" },
  cap: { type: "string" },
  most: { type: "string" },
  check: { type: "boolean" },
  look: { type: "string" },
  still: { type: "boolean" },
  braille: { type: "boolean" },
  blocks: { type: "boolean" },
  "check-font": { type: "boolean" },
  "made-up": { type: "boolean" },
  home: { type: "string" },
} as const;

export type Flags = ReturnType<typeof parse>["values"];
const parse = (argv: readonly string[]) => parseArgs({ args: [...argv], options: OPTIONS, allowPositionals: true });

/** Runs one command. Returns the exit code: 0 when it did what was asked. */
export async function runCli(argv: readonly string[], io: Io): Promise<number> {
  let flags: Flags;
  let words: string[];
  try {
    ({ values: flags, positionals: words } = parse(argv));
  } catch (error) {
    io.say(error instanceof Error ? (error.message.split("\n")[0] as string) : "That is not a command.");
    return 1;
  }
  const [command, ...rest] = words;
  if (flags.help || command === undefined || command === "help") {
    io.say(HELP);
    return 0;
  }
  const one = () => {
    if (rest.length !== 1) throw new Stop(`Say which rule: lines ${command} <rule>.`);
    return rest[0] as string;
  };
  try {
    switch (command) {
      case "init":
        return await init(io, flags);
      case "setup":
        return await setup(io, flags);
      case "status":
        return await status(io);
      case "new":
        return await newRule(io, one());
      case "runs":
        if (rest.length !== 2) throw new Stop("Say which rule, and where: lines runs <rule> brief, or lines runs <rule> asked.");
        return await runsIn(io, flags, rest[0] as string, rest[1] as string);
      case "accept":
      case "undo":
      case "delete":
      case "off":
      case "on":
      case "reopen":
        return await yes(io, flags, command, one());
      case "sign":
        return await sign(io, flags, one());
      case "except":
        return await except(io, flags, one());
      case "cases":
        return await cases(io, flags, rest);
      case "models":
        return await models(io);
      case "race":
        return await race(io, flags, one());
      case "watch":
        return await watch(io, flags, rest);
      case "connect":
        return await connectCommand(io, flags, rest);
      case "wall":
        return await wall(io, flags, rest);
      case "brief":
        return await brief(io, flags);
      default:
        throw new Stop(`There is no lines ${command}. lines help says what there is.`);
    }
  } catch (error) {
    // Plain words are said. Anything else is a fault of ours, and is thrown with where it was.
    if (!(error instanceof Error) || !["Stop", "RepoError", "Moved", "IssuesError", "NotItsShape"].includes(error.name)) throw error;
    io.say(error.message);
    return 1;
  }
}
