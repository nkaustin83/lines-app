// What the built pages may not hold. Run after pnpm build's two builds.
//
// The page anyone may read has no way to start a model call or to write a rule. Nate's words on wb-eve, Dec 8: "It runs on my
// machine only. The hosted page has no route that starts a model call." main.tsx takes the agent and the folder only under
// import.meta.env.DEV, so a build drops both, and this proves it. The page a person signs in to may ask this Lines' own
// routes, each by name below, and no other, and may keep a draft. One of them, the chat, may start a model call, behind the
// sign-in: Nate's words, Dec 11, "The user needs to have the ability to chat". Everything else refused in the one is in the other.
//   node scripts/check-hosted.mjs [folder]
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const dist = resolve(process.argv[2] ?? fileURLToPath(new URL("../dist", import.meta.url)));
/** No page built may hold one. */
const EVERYWHERE = [
  [/\/eve\/v1(?!\/lines\/(?:rules|race|race\/missed|running|labels|who|people|chat|drafts|kept|comments|agents|auth\/oauth2\/consent|auth\/oauth2\/authorize|sign-in\?another|sign-in\?create|sign-in\?with=google&create|sign-in\?with=google|sign-in\/code|sign-in\/enter|link\/github|unlink\/github|app-key|brief-today|setup\/repos|setup\/channels|setup|sign-in\?create&then=setup|sign-in\?with=google&create&then=setup|sign-in|sign-out)(?=["'`])|\/mcp(?:-key)?(?=["'`]))/, "a route it may not ask"],
  [/eve\/client/, "eve's client"],
  [/sessions\.create/, "eve's client"],
  [/127\.0\.0\.1:4328/, "the agent's dev port"],
  [/AI_GATEWAY/, "the gateway key's name"],
  // The lab is for Nate's machine too: parts Nate has not looked at yet, with made-up rules.
  [/lines-lab/, "the lab"],
  // The folder grant, and its writes, are for the owner's own machine.
  [/showDirectoryPicker/, "the folder grant"],
  [/createWritable/, "a way to write a file"],
  [/removeEntry/, "a way to take a file out"],
  // A key has no place in a page.
  [/LINES_SESSION_SECRET|LINES_GITHUB_|client_secret|ghu_|access_token/, "a key's name"],
];
/** Nor may the page anyone may read. */
const VISITOR = [
  [/\/eve\/v1/, "this Lines' own routes"],
  [/ruleset-drafts/, "an admin's drafts"],
  [/What you may do here|Waiting for your yes/, "the page a person signs in to"],
];
/** The admin's own files, and the setup page's, Phase D, each built by itself. One by any other name is held to the stricter list. */
const ADMINS = /^(admin\.html|assets\/admin-[\w-]+\.js|setup\.html|assets\/setup-[\w-]+\.js)$/;

const files = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : [join(dir, n)]));
const found = [];
const seen = [];
for (const f of files(dist)) {
  if (!/\.(js|mjs|html|css|map|json|txt)$/.test(f)) continue;
  const name = f.slice(dist.length + 1).replaceAll("\\", "/");
  seen.push(name);
  const text = readFileSync(f, "utf8");
  for (const [mark, what] of ADMINS.test(name) ? EVERYWHERE : [...EVERYWHERE, ...VISITOR]) {
    const at = mark.exec(text);
    if (at) found.push(`${name} holds ${what}: ${at[0]}`);
  }
  // One zod in a page: each copy names its own classes once, ZodString and ZodError among them. vite.config.ts's dedupe keeps it one.
  if (name.endsWith(".js")) {
    for (const cls of ["ZodString", "ZodError"]) {
      const copies = text.match(new RegExp(`[\`"']${cls}[\`"'],`, "g"))?.length ?? 0;
      if (copies > 1) found.push(`${name} holds ${copies} copies of zod (${cls} is made ${copies} times)`);
    }
  }
}
// The dedupe gives packages/shapes the workbench's zod. Asking for different versions would run the shapes on one they were not
// written for, with no error until a page parses with it, so the two must ask for the same.
const zodOf = (path) => JSON.parse(readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8")).dependencies?.zod ?? null;
const zods = { workbench: zodOf("../package.json"), shapes: zodOf("../../../packages/shapes/package.json") };
if (!zods.workbench || zods.workbench !== zods.shapes) found.push(`the workbench asks for zod ${zods.workbench} and packages/shapes for ${zods.shapes}: one copy is kept, so they must ask for the same`);
// Both pages are there, each with its own code, or nothing above says much.
const front = seen.includes("index.html") ? readFileSync(join(dist, "index.html"), "utf8") : "";
if (!front || !seen.some((n) => /^assets\/index-/.test(n)) || /admin-/.test(front)) found.push("the page anyone may read is not there by itself");
if (!seen.includes("admin.html") || !seen.some((n) => /^assets\/admin-/.test(n))) found.push("the page an admin signs in to is not there");
if (!seen.includes("setup.html") || !seen.some((n) => /^assets\/setup-/.test(n))) found.push("the setup page is not there");
if (found.length) {
  console.log(`A built page holds what it may not:\n${found.join("\n")}`);
  process.exit(1);
}
console.log("The page anyone may read holds no way to a model, no lab, no route, and no way to write a rule. The one a person signs in to holds only this Lines' own routes, and the chat alone may start a model call. Each page holds one zod.");
