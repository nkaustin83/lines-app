// What the read addresses answer, GET alone, at /eve/v1/lines/read, to an application a person allowed to read and nothing else. Nate's
// Pick 2 of Dec 20. The server makes them, apps/workbench/server/read-routes.ts, and the terminal app reads them: both test against this.
// No answer holds a word of what was asked, a case, a key, the address of an account, or an application's id. A person's id is in one place:
// who accepted a rule or signed its lines, where they are a Lines account and not a GitHub handle, as git has them.
//
// The app on someone's machine and the Lines it reads are of two ages. So a word the app does not know is left out and breaks nothing, and
// the server's own tests hold that it sends none: what it sends reads back the same. A change an older app cannot read gets a new version.
import { z } from "zod";

import { LineSchema } from "./lines.ts";
import { RuleSchema } from "./rule.ts";

const when = z.iso.datetime();
/** In every answer. An app that reads another number says that it, or this Lines, is out of date, and shows nothing it may have wrong. */
export const READ_VERSION = 1;
const version = z.literal(READ_VERSION);
/** The commit this Lines was built from, or null where it does not know. It changes when a deploy ends: then /rules is worth reading again. */
const built = z.string().nullable();

/** GET /rules: the rules as this Lines was built, accepted and on, for every role. A draft, and a rule that is off, are not in it. */
export const ReadRulesSchema = z
  .object({
    version,
    built,
    rules: z.array(
      z.object({
        /** rule.json, as it was built, but for who drafted it: a name there with an "@" in it is sent as "Lines account, by hand". */
        rule: RuleSchema,
        /** In the Brief, on each new issue, or only when asked. */
        runs: z.enum(["brief", "asked"]),
        /** Its signed lines, as lines.json has them, with who signed and when. Empty: none is signed. The lane may still close one. */
        lines: z.array(LineSchema),
      }),
    ),
  });

/** GET /brief: the last Brief, as the web shows it. `at` null: none has been posted. At most 30 items; the counts are of every card. */
export const ReadBriefSchema = z
  .object({
    version,
    built,
    at: when.nullable(),
    filed: z.number().int().nonnegative(),
    asked: z.number().int().nonnegative(),
    /** A Flag's sure noes, in neither count. */
    sureNo: z.number().int().nonnegative(),
    /** An issue is its repo and number alone. `pick` is the label it filed, or the option it suggested. It does not say whether one still waits. */
    items: z.array(z.object({ subject: z.string(), rule: z.string(), pick: z.string().nullable(), filed: z.boolean() })).max(30),
  });

/** The most asks in one answer. A day's asks are counted on the app's screen, so it reads them all once, and then only what came since. */
export const READ_ASKS_MOST = 500;
/**
 * GET /asks?from=<time>, the first time: the asks from that moment on, oldest first. The time is the person's own midnight, or half an hour
 * ago where that is earlier, as an ISO time. Then /asks?after=<id>: those that came after that one, and an empty list when none did. While there is
 * none yet, `from` again. With both, `after` holds. With neither it is refused, as "after". The owner's are everyone's. Anyone else's are their own.
 */
export const ReadAsksSchema = z
  .object({
    version,
    built,
    /** More came after the last of these: ask again with its id. */
    more: z.boolean(),
    /** When this Lines began to count asks. */
    began: when.nullable(),
    asks: z
      .array(
        z.object({
          /** This row's own name, for `after`. It says nothing. */
          id: z.string().min(1),
          at: when,
          /** The application's name, by its own word, or a key's by its person's. Null where it gave none. */
          application: z.string().nullable(),
          way: z.enum(["key", "signed-in"]),
          /** Whose it is, by name: on the owner's list alone, of another person's. */
          by: z.string().optional(),
          /** Null where the name that was asked is no rule that is on. */
          rule: z.string().nullable(),
          model: z.string().nullable(),
          outcome: z.enum(["sure", "likely", "approval required", "not on", "failed", "stopped"]),
          /** Null: no cost was said. It is never 0 for that. */
          costUsd: z.number().nonnegative().nullable(),
        }),
      )
      .max(READ_ASKS_MOST),
  });

/**
 * Anything else. 401 "ended": connect again, after one try to refresh. 403 "waits": the account waits for the owner's yes. 400 "after": no
 * such row, or no time, so read again with `from`. 503 "unread": the database did not answer. `why` is a sentence fit to show.
 */
export const ReadRefusedSchema = z.object({ refused: z.enum(["ended", "waits", "after", "unread"]), why: z.string() });

export type ReadRules = z.infer<typeof ReadRulesSchema>;
export type ReadBrief = z.infer<typeof ReadBriefSchema>;
export type ReadAsks = z.infer<typeof ReadAsksSchema>;
export type ReadRefused = z.infer<typeof ReadRefusedSchema>;
