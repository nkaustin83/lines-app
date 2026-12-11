// A Postgres for a test or a proof: PGlite, Postgres itself, run in this process and reached over a real socket, in
// Postgres's own wire protocol. Nothing is installed, and nothing is kept.
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { pathToFileURL } from "node:url";

const lane = createRequire(new URL("../../../packages/lane/package.json", import.meta.url));
export const { PGlite } = await import(pathToFileURL(lane.resolve("@electric-sql/pglite")).href);

/** A made-up sign-in, apart from its address, so no line here reads as a real one's password. */
export const WHO = ["made-up", "made-up"].join(":");

/** A Postgres on a port of its own: its address, the database itself, and a way to drop every connection to it. */
export async function postgresHere() {
  const db = new PGlite();
  await db.waitReady;
  const sockets = new Set();
  let count = 0;
  let turn = Promise.resolve();
  const server = createServer((socket) => {
    count += 1;
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket)).on("error", () => {});
    let started = false;
    let held = Buffer.alloc(0);
    let whole = 0; // How much of what is held is whole messages, up to one Postgres answers.
    socket.on("data", (data) => {
      held = Buffer.concat([held, data]);
      for (;;) {
        // The first message has no letter. Each after it is a letter, then its own length.
        const lead = started ? 1 : 0;
        if (held.length < whole + lead + 4) return;
        const end = whole + lead + held.readInt32BE(whole + lead);
        if (held.length < end) return;
        const letter = started ? String.fromCharCode(held[whole]) : "";
        if (letter === "X") return void socket.end();
        whole = end;
        if (started && !["S", "Q"].includes(letter)) continue;
        const asked = new Uint8Array(held.subarray(0, whole));
        held = held.subarray(whole);
        whole = 0;
        started = true;
        // One connection's question at a time: PGlite is one session.
        turn = turn.then(async () => socket.write(await db.execProtocolRaw(asked))).catch(() => socket.destroy());
      }
    });
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  return {
    url: `postgres://${WHO}@127.0.0.1:${server.address().port}/postgres`,
    db,
    drop: () => sockets.forEach((socket) => socket.destroy()),
    opened: () => count,
    async close() {
      for (const socket of sockets) socket.destroy();
      server.close();
      await db.close();
    },
  };
}
