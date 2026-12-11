// Loaded before anything else by scripts/prove-guard.mjs. It writes down every address this process tries to reach
// beyond this machine, and stops it there. So the proof can show what would have gone out, and nothing ever does.
import { appendFileSync } from "node:fs";
import dns from "node:dns";
import net from "node:net";

const LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|::1|0\.0\.0\.0|::)$/i;
const note = (host) => appendFileSync(process.env.WATCH_FILE, `${host}\n`);
const stopped = (host) => Object.assign(new Error(`prove-guard stopped a call to ${host}`), { code: "ECONNREFUSED" });

const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const options = typeof first === "object" && first !== null ? first : { port: first, host: typeof args[1] === "string" ? args[1] : undefined };
  const host = options.path ? null : (options.host ?? "localhost");
  if (host !== null && !LOCAL.test(host)) {
    note(options.servername ?? host);
    process.nextTick(() => this.destroy(stopped(host)));
    return this;
  }
  return connect.apply(this, args);
};
const lookup = dns.lookup;
dns.lookup = function (host, ...rest) {
  if (host && !LOCAL.test(host)) {
    note(host);
    const done = rest.at(-1);
    process.nextTick(() => done(stopped(host)));
    return {};
  }
  return lookup.call(this, host, ...rest);
};
