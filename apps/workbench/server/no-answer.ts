// When the database gives no answer: how that is told from one that answered with an error, and whether this copy of the server has ever
// read its settings. It imports nothing, so the settings and the sign-in can both read it.

/** Who is here, when the database did not say. Not null, which is no one: whoever asks has to answer for each, and the type check holds it. */
export const NO_ANSWER = "no answer";

/** What Node says when an address could not be reached, or the line to it was cut. */
const UNREACHED = new Set(["ECONNREFUSED", "ECONNRESET", "ECONNABORTED", "ENOTFOUND", "EAI_AGAIN", "ETIMEDOUT", "EHOSTUNREACH", "EHOSTDOWN", "ENETUNREACH", "ENETDOWN", "EPIPE"]);
/**
 * What Postgres says when it takes no connection at all, or drops the one it had: its class 08, shutting down, starting up, and full. XX000 is a
 * fault inside itself, and what a hosted one's front door gives for faults of its own. Either way the question got no answer.
 */
const TURNED_AWAY = /^(08...|57P0[123]|53300|XX000)$/;
/** What the driver says in words alone, with no code: pg, pg-pool. */
const CUT_OFF = /^(timeout exceeded when trying to connect|Connection terminated|Client has encountered a connection error|Query read timeout)/;
/** What Neon's front door says for a database that it could not start or reach, wherever it stands in the message: neon.com/docs/connect/connection-errors. */
const FRONT_DOOR = /couldn't connect to compute node|limit of concurrently active endpoints|active endpoints limit exceeded|no more connections allowed/i;

/**
 * Whether an error is a database that gave no answer, at any depth, since the sign-in library wraps what it meets. One that answered with an
 * error, such as a table that is not there yet, has answered. Anything not known here is not taken for the database's silence, so a person
 * whose cookie is damaged is never told to wait for it.
 */
export function gaveNoAnswer(error: unknown, depth = 0): boolean {
  if (!error || typeof error !== "object" || depth > 5) return false;
  const { code, message, cause, errors } = error as { code?: unknown; message?: unknown; cause?: unknown; errors?: unknown };
  if (typeof code === "string" && (UNREACHED.has(code) || TURNED_AWAY.test(code))) return true;
  if (typeof message === "string" && (CUT_OFF.test(message) || FRONT_DOOR.test(message))) return true;
  return gaveNoAnswer(cause, depth + 1) || (Array.isArray(errors) && errors.some((e) => gaveNoAnswer(e, depth + 1)));
}

/**
 * How long one request may wait, in all, for its settings and for who is asking. Each question to a silent database has a limit of its own,
 * but they are asked one after another, and the first in a copy waits out the sign-in library's own start too: over 20 seconds, measured on
 * Dec 24. The Brief gives an application's check the same.
 */
export const CHECK_MS = 15_000;
/** There is always this much left, so one who needs nothing of the database is answered though the settings took all the rest. */
export const LEAST_MS = 1_000;
/** What is thrown for an answer that is late: a silence, as the driver's own is. */
export const late = (): Error => Object.assign(new Error("Late."), { code: "ETIMEDOUT" });
/**
 * How long a press may wait in all, counted from the press, with who is asking in it: for the person's own GitHub token, for another press of
 * the same race, and for signing out. And what is left for the token where GitHub took the rest: it asks the database 6 questions, or 7 and
 * GitHub one.
 */
export const PRESS_MS = 20_000;
export const TOKEN_LEAST_MS = 5_000;
const began = new WeakMap<object, number>();
/** What this request asks for, or NO_ANSWER once its time is over. What is late goes on by itself, and no one is let in by it. */
export async function inItsTime<T>(request: object, work: () => Promise<T>, { most, least } = { most: CHECK_MS, least: LEAST_MS }): Promise<T | typeof NO_ANSWER> {
  const since = began.get(request) ?? Date.now();
  began.set(request, since);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work(), new Promise<typeof NO_ANSWER>((late) => void (timer = setTimeout(late, Math.max(least, since + most - Date.now()), NO_ANSWER)))]);
  } finally {
    clearTimeout(timer);
  }
}

let unread = false;
/** Whether this copy has never read its settings, since the database gave no answer: then it knows neither whether sign-in is set up nor how. */
export const settingsUnread = (): boolean => unread;
/** For settings.ts alone, at each read. The first good one ends it. */
export const noteSettings = (never: boolean): void => void (unread = never);
