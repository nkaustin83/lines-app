/** A time as the glance and the cards write it, with no comma: "Dec 23 at 5:23 PM". */
export const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).replace(",", " at");
