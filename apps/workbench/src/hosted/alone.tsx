// The pages with one thing in their middle: signing in, and being turned away. Nate's picks, Dec 11, from three of each:
// "Sign-in page: B. Refused page: B."
import { Button, Tag } from "@wxbase/ui";
import { type ReactNode, StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { inLook } from "../mount.tsx";
import { MARK } from "../page.ts";

// Nate's mark, drawn in the ink of the words under it.
const MARK_STYLE = { maskImage: `url(${JSON.stringify(MARK)})`, maskSize: "100% 100%", width: 40, height: 40 };

function Alone({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main data-alone="" className="flex min-h-dvh flex-col items-center justify-center gap-2 bg-bg p-6 text-center text-text">
      <span aria-hidden="true" data-mark="" className="mb-3 block bg-current" style={MARK_STYLE} />
      <h1 className="m-0 font-display text-xl font-label">{title}</h1>
      {children}
    </main>
  );
}
const Words = ({ children }: { children: ReactNode }) => <p className="m-0 max-w-[46ch] text-text-2">{children}</p>;
const Buttons = ({ children }: { children: ReactNode }) => <div className="mt-4 flex flex-wrap justify-center gap-2">{children}</div>;

/** Signing in. With no sign-in here, why, and a way back. */
export function SignIn({ setUp, go }: { setUp: boolean; go: { in: () => void; home: () => void } }) {
  return (
    <Alone title="Sign in to Lines">
      <Words>{setUp ? "Admins sign in here to change a rule." : "Sign-in is not set up here yet. This Lines' owner sets it up."}</Words>
      <Buttons>
        {setUp ? (
          <Button tone="primary" onClick={go.in}>
            Sign in with GitHub
          </Button>
        ) : (
          <Button onClick={go.home}>Back to Lines</Button>
        )}
      </Buttons>
    </Alone>
  );
}

/** Turned away. It names the account they came as, and never an admin or the owner. */
export function TurnedAway({ cameAs, go }: { cameAs: string | null; go: { another: () => void; home: () => void } }) {
  return (
    <Alone title="Ask the owner">
      <Words>Only this Lines' admins can sign in. Ask its owner to add you.</Words>
      {cameAs ? (
        <p className="m-0 mt-2 flex flex-wrap items-center justify-center gap-2 text-sm text-text-2">
          You came from GitHub as <Tag>{cameAs}</Tag>
        </p>
      ) : null}
      <Buttons>
        <Button tone="primary" onClick={go.another}>
          Try another account
        </Button>
        <Button onClick={go.home}>Back to Lines</Button>
      </Buttons>
    </Alone>
  );
}

export function showAlone(title: string, what: ReactNode): void {
  inLook();
  document.title = title;
  const root = document.getElementById("root");
  if (!root) throw new Error("The page has no root element.");
  createRoot(root).render(<StrictMode>{what}</StrictMode>);
}
