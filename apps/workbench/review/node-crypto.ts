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
export const randomBytes = (n: number) => ({ toString: () => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, "0")).join("") });

/** The one thing the stand-in does with a Buffer: a file's text, as GitHub sends it. */
(globalThis as unknown as { Buffer: unknown }).Buffer ??= { from: (text: string) => ({ toString: () => btoa(String.fromCharCode(...new TextEncoder().encode(text))) }) };
