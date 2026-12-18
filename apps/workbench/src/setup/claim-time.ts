// When the Slack claim's code ends, in the owner's own clock, by Nate's order of Dec 17, part 2: "put a "New code" button beside it
// and the time it ends, such as "Good until 1:23 p.m."". The browser's own zone and language, unless a test names them.

/** A time of day as a person reads it: "1:23 p.m." in English, or the language's own way, such as "13:23". */
export function clockOf(at: string | number, { locale, timeZone }: { locale?: string; timeZone?: string } = {}): string {
  const parts = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", ...(timeZone ? { timeZone } : {}) }).formatToParts(new Date(at));
  const period = (v: string) => {
    const bare = v.replace(/\./g, "").toLowerCase();
    return bare === "am" ? "a.m." : bare === "pm" ? "p.m." : v;
  };
  return parts
    .map((p) => (p.type === "dayPeriod" ? period(p.value) : p.value))
    .join("")
    .replace(/[  ]/g, " ");
}

/** Whether a code that ends at `until` has ended at `now`. One that cannot be read has ended. */
export const ended = (until: string, now: number): boolean => {
  const at = Date.parse(until);
  return Number.isNaN(at) || at <= now;
};
