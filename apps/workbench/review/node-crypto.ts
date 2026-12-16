// In place of node:crypto, for the walk alone, which runs the engine's stand-in GitHub in a browser. Its ids look like git's,
// and guard nothing.
function ids(text: string): string {
  let out = "";
  for (let part = 0; part < 5; part++) {
    let h = 0x811c9dc5 ^ (part * 0x9e3779b1);
    for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
    out += (h >>> 0).toString(16).padStart(8, "0");
  }
  return out;
}
export const createHash = () => {
  let all = "";
  const hash = { update: (t: string) => ((all += t), hash), digest: () => ids(all) };
  return hash;
};
/** server/sign-in.ts counts codes for an address by a keyed hash. The walk asks for no code, so this guards nothing either. */
export const createHmac = (_algorithm: string, key: string) => {
  let all = key;
  const hash = { update: (t: string) => ((all += `\u0000${t}`), hash), digest: () => ids(all) };
  return hash;
};
export const randomBytes = (n: number) => ({ toString: () => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, "0")).join("") });

/** The one thing the stand-in does with a Buffer: a file's text, as GitHub sends it. */
(globalThis as unknown as { Buffer: unknown }).Buffer ??= { from: (text: string) => ({ toString: () => btoa(String.fromCharCode(...new TextEncoder().encode(text))) }) };

/** server/app-token.ts seals and signs with these. The walk keeps no App key, so they never run here: each says so if it does. */
const notInTheWalk = (name: string) => () => {
  throw new Error(`${name} does not run in the walk.`);
};
export const createCipheriv = notInTheWalk("createCipheriv");
export const createDecipheriv = notInTheWalk("createDecipheriv");
export const createPrivateKey = notInTheWalk("createPrivateKey");
export const hkdfSync = notInTheWalk("hkdfSync");
export const sign = notInTheWalk("sign");
// And server/setup/hosted-setup.ts, the setup page's routes: the walk never sets up.
export const randomInt = notInTheWalk("randomInt");
export const timingSafeEqual = notInTheWalk("timingSafeEqual");
