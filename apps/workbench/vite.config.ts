// The workbench page. Built the way WX's lab builds the shell, with the React compiler on,
// so the shell runs here as WX tests it.
import { fileURLToPath } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin, searchForWorkspaceRoot } from "vite";

// The workbench reads four things from the repo around it: what a yes changes, packages/rules; rule.json's frozen shape, packages/shapes; the one place
// that names Lines' owner, config/owner.json; and each rule's rule.json, read as the page is built, src/rules/rule-files.ts.
// The dev server may serve those four folders and nothing else beyond it.
const outside = ["../../packages/rules", "../../packages/shapes", "../../config", "../../rules"].map((p) => fileURLToPath(new URL(p, import.meta.url)));

// wb-eve: the dev server passes /eve to the drafting agent's eve dev server on this machine, started with pnpm agent,
// which listens on this port. Only the dev server: a built page has no proxy, and no route that starts a model call.
const EVE_PORT = 4328;

// Lines' look draws its words in Geist and its numbers and marks in Geist Mono, src/looks/lines-geist.json. A page's styles name both, but a
// browser asks for a font only once a word is drawn in it: so the first words came in the device's own font, and moved when Geist did. The
// head asks for what the page's first screen is drawn in, with the page's code, and no more: one that is not used costs a download. The
// setup page's first screen has no number and no mark in it. browser/first-fonts.spec.ts reads what each page uses.
const firstFonts = (mode: string) => (mode === "setup" ? ["geist-variable"] : ["geist-variable", "geist-mono-variable"]);
const earlyFonts = (faces: string[]): Plugin => ({
  name: "lines:early-fonts",
  transformIndexHtml: {
    order: "post",
    handler(_, { bundle }) {
      // The dev server names no built file, and nothing it serves is far away.
      if (!bundle) return;
      return faces.map((face) => {
        const file = Object.keys(bundle).find((f) => f.startsWith(`assets/${face}-`) && f.endsWith(".woff2"));
        if (!file) throw new Error(`The build has no font file for ${face}, which the page's head asks for.`);
        return { tag: "link", attrs: { rel: "preload", as: "font", type: "font/woff2", crossorigin: "", href: `/${file}` }, injectTo: "head" };
      });
    },
  },
});

/** The two pages for his eye alone, each one file with everything in it. */
const ONE_FILE = ["flow", "variants"];

export default defineConfig(({ mode }) => ({
  plugins: [...(ONE_FILE.includes(mode) ? [] : [earlyFonts(firstFonts(mode))]), tailwindcss(), react({ compiler: { panicThreshold: "all_errors" } })],
  // When the rule files were read: the build's time, or, in development, when the server started.
  define: { __LINES_BUILT_AT__: JSON.stringify(new Date().toISOString()) },
  // Three pages, each built by itself, so the one anyone may read shares no code with the one an admin signs in to, nor with the
  // setup page, Phase D: pnpm build.
  // And two for Nate's eye alone, made by scripts/review.mjs: no build that goes out has either.
  build: {
    rollupOptions: { input: fileURLToPath(new URL(mode === "admin" ? "admin.html" : mode === "setup" ? "setup.html" : mode === "flow" ? "review/flow.html" : mode === "variants" ? "review/variants.html" : "index.html", import.meta.url)) },
    // A page for his eye is one file, so everything in it is inside it.
    ...(ONE_FILE.includes(mode) ? { assetsInlineLimit: 100_000_000, cssCodeSplit: false, modulePreload: false } : {}),
  },
  // One zod in every page. packages/shapes and the workbench each depend on zod, and each resolved its own copy, so every page held
  // two: the shapes' copy, from the root's node_modules, and the workbench's own. dedupe makes every import of zod resolve from here.
  // scripts/check-hosted.mjs fails a build with a second copy, or with the two asking for different versions.
  resolve: { dedupe: ["zod"], ...(mode === "flow" ? { alias: { "node:crypto": fileURLToPath(new URL("review/node-crypto.ts", import.meta.url)), "node:async_hooks": fileURLToPath(new URL("review/node-async-hooks.ts", import.meta.url)) } } : {}) },
  server: { port: 4327, strictPort: true, proxy: { "/eve": { target: `http://127.0.0.1:${EVE_PORT}` } }, fs: { allow: [searchForWorkspaceRoot(process.cwd()), ...outside] } },
  preview: { port: 4327, strictPort: true },
}));
