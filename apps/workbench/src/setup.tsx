// The setup page's entry, Phase D. It is built with the admin page, as a page of its own.
import { WORDS } from "./first-fonts.ts";
import { codeDoor } from "./hosted/code-door.ts";
import { showAlone } from "./hosted/alone.tsx";
import { SetupPage } from "./setup/setup-page.tsx";
import { setupDoor } from "./setup/setup-door.ts";

const get: typeof fetch = (input, init) => fetch(input, { ...init, credentials: "same-origin" });
const go = (to: string) => location.assign(to);

showAlone(
  "Set up Lines",
  <SetupPage
    door={setupDoor(get)}
    trouble={new URLSearchParams(location.search).get("trouble")}
    go={{
      to: go,
      again: () => location.reload(),
      // A sign-in begun here comes back here, so the first may claim the owner at once.
      signIn: { github: () => go("/eve/v1/lines/sign-in?create&then=setup"), google: () => go("/eve/v1/lines/sign-in?with=google&create&then=setup") },
      codes: codeDoor(get),
      doc: document,
    }}
  />,
  [WORDS],
);
