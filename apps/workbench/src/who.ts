// Who is looking. Planning's word, Dec 10: "A visitor is never treated as me, and cannot accept, convert, delete, or sign."
// The owner only on Nate's own machine: the dev server, opened at this machine's own address. Anyone else is a visitor, and
// so is anyone at all on a built page, whatever address it is served from. Nate's notes on judge-browser, Dec 8: "Read only is
// held on the server, not by hiding buttons." So a built page does not hold the code that writes: main.tsx leaves it out, and
// scripts/check-hosted.mjs fails a build that has it.
export type Looking = { readonly kind: "person"; readonly id: string; readonly name: string };

/** No GitHub handle can read like this one, so it is never the owner's. */
export const VISITOR: Looking = { kind: "person", id: "-visitor-", name: "Visitor" };
const THIS_MACHINE = ["localhost", "127.0.0.1", "[::1]"];

export const whoIsLooking = ({ dev, host, owner }: { dev: boolean; host: string; owner: string }): Looking => (dev && THIS_MACHINE.includes(host) ? { kind: "person", id: owner, name: "Nate" } : VISITOR);
