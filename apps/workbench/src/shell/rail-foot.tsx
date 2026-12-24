// The rail's foot: who is here, and their menu. Nate's words, Dec 19: "We need a section in the rail like Vercel's Sidebar Footer User
// Menu [...] use the lines mark icon instead of a profile picture." It is drawn in the rail, under what the base draws there, through the
// base's bench.frame: so it stays at the foot while the rail shows its list or Settings, and it comes with a phone's rail.
//
// The menu opens above it, inside the rail, so the pointer and the focus never leave the rail, and a hidden rail that is peeked at stays.
import { modeSettings, type ModeSetting, showSettings } from "@wxbase/shell";
import { Count } from "@wxbase/ui";
import { type ReactNode, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

import { MARK } from "../page.ts";
import { leave } from "../ruleset/leave.ts";
import { LINKS } from "./links.ts";
import type { SettingsPages } from "./settings-pages.ts";

/** Who the foot is for. With no account there is no `out`, and a visitor has `signIn` in its place. */
export type Here = {
  readonly name: string;
  /** The way their account was made, or why there is none. */
  readonly under: string;
  /** Signs out: null when it is done, or why not. */
  readonly out?: (() => Promise<string | null>) | undefined;
  readonly signIn?: (() => void) | undefined;
  /** How many people wait for the owner's yes. */
  readonly waiting?: { now(): number; listen(heard: () => void): () => void } | undefined;
};

const MARK_STYLE = { maskImage: `url(${JSON.stringify(MARK)})`, maskSize: "100% 100%", width: 24, height: 24 };
const MODES: Record<ModeSetting, string> = { system: "System", light: "Light", dark: "Dark" };
const ORDER: readonly ModeSetting[] = ["system", "light", "dark"].filter((m): m is ModeSetting => (modeSettings as readonly string[]).includes(m));
const DRAWN: Record<ModeSetting | "gear" | "home" | "docs" | "out", ReactNode> = {
  system: <path d="M2.5 3.5h11v7h-11zM6 13h4M8 10.5V13" />,
  light: <path d="M8 5.2a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6ZM8 1.5v1.4M8 13.1v1.4M1.5 8h1.4M13.1 8h1.4M3.4 3.4l1 1M11.6 11.6l1 1M12.6 3.4l-1 1M4.4 11.6l-1 1" />,
  dark: <path d="M13.2 9.6A5.6 5.6 0 0 1 6.4 2.8a5.6 5.6 0 1 0 6.8 6.8Z" />,
  gear: <path d="M6.9 1.8L9.1 1.8L9.4 3.4L10.6 3.9L11.9 3L13 4.1L12.1 5.4L12.6 6.6L14.2 6.9L14.2 9.1L12.6 9.4L12.1 10.6L13 11.9L11.9 13L10.6 12.1L9.4 12.6L9.1 14.2L6.9 14.2L6.6 12.6L5.4 12.1L4.1 13L3 11.9L3.9 10.6L3.4 9.4L1.8 9.1L1.8 6.9L3.4 6.6L3.9 5.4L3 4.1L4.1 3L5.4 3.9L6.6 3.4ZM8 5.9a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 0 1 0-4.2Z" />,
  home: <path d="M2.5 7.5 8 2.8l5.5 4.7M4 6.6v6.6h8V6.6M6.7 13.2V9.4h2.6v3.8" />,
  docs: <path d="M8 4.2C6.6 3.2 4.6 3 2.4 3.2v9c2.2-.2 4.2 0 5.6 1 1.4-1 3.4-1.2 5.6-1v-9C11.4 3 9.4 3.2 8 4.2Zm0 0v9" />,
  out: <path d="M6.5 2.8h-3v10.4h3M10 5l3 3-3 3M13 8H6" />,
};
const Drawn = ({ what }: { what: keyof typeof DRAWN }) => (
  <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 shrink-0 text-rail-text-2" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    {DRAWN[what]}
  </svg>
);

const ROW = "wx-btn flex w-full items-center gap-2 rounded-sm px-2 py-1 text-left text-sm text-rail-text no-underline hover:bg-rail-border";
const noOne = () => () => {};
const none = () => 0;
const WAITS = { one: "person waits for your yes", other: "people wait for your yes" };
const waitWords = (n: number) => (n === 1 ? `1 ${WAITS.one}` : `${n} ${WAITS.other}`);

export function RailFoot({ here, pages, mode, onMode }: { here: Here; pages: SettingsPages | null; mode: ModeSetting; onMode: (mode: ModeSetting) => void }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  const waiting = useSyncExternalStore(here.waiting?.listen ?? noOne, here.waiting?.now ?? none);
  const foot = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const shut = () => {
    setOpen(false);
    setWhy(null);
  };
  useEffect(() => {
    if (!open) return undefined;
    menu.current?.querySelector<HTMLElement>("button, a")?.focus();
    // Esc shuts the menu and only it. On the window, so it is heard before the shell's own, which shuts a phone's rail.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        e.preventDefault();
        setOpen(false);
        setWhy(null);
        row.current?.focus();
      }
    };
    const onPress = (e: PointerEvent) => {
      if (!(e.target instanceof Node) || !foot.current?.contains(e.target)) {
        setOpen(false);
        setWhy(null);
      }
    };
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onPress, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onPress, true);
    };
  }, [open]);
  /** The arrows step through what the menu holds, beside Tab. */
  const arrows = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const all = [...(menu.current?.querySelectorAll<HTMLElement>("button:not(:disabled), a") ?? [])];
    const at = all.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    all[(at + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length]?.focus();
  };
  /** Through leave, so a key that is shown once is never lost without a word. */
  const signOut = async () => {
    if (!here.out) return;
    setBusy(true);
    setWhy(null);
    const no = await here.out();
    setBusy(false);
    if (no) setWhy(no);
  };
  return (
    <div
      ref={foot}
      data-rail-foot=""
      onBlur={(e) => (e.relatedTarget instanceof Node && !e.currentTarget.contains(e.relatedTarget) ? shut() : undefined)}
      className="sticky -bottom-3 z-20 -mx-2 mt-auto -mb-3 border-t border-rail-border bg-rail-bg px-2 py-2"
    >
      {open ? (
        <div ref={menu} id={`${id}-menu`} role="group" aria-label="Your menu" data-rail-menu="" onKeyDown={arrows} className="absolute inset-x-2 bottom-full mb-1 grid max-h-[calc(100dvh-var(--wx-space-7)*2)] gap-px overflow-y-auto rounded-lg border border-border-2 bg-surface p-1 text-text shadow-lifted">
          <div className="flex items-center gap-2 border-b border-border px-2 pt-1 pb-2">
            <span className="grid min-w-0 flex-1">
              <b data-menu-name="" className="text-sm font-label wrap-anywhere">{here.name}</b>
              <span data-menu-under="" className="text-xs text-text-2 wrap-anywhere">
                {here.under}
              </span>
            </span>
            {/* It reaches into the menu's own edge, so its drawing stands over the ones below, and its focus ring is inside it. */}
            <button type="button" aria-label="Settings" title="Settings" onClick={() => (shut(), showSettings())} className="wx-btn -mr-2 grid size-[var(--wx-press-area)] shrink-0 items-center justify-items-end rounded-sm pr-2 hover:bg-bg-2 focus-visible:outline-offset-[calc(-1*var(--wx-focus-width))]!">
              <Drawn what="gear" />
            </button>
          </div>
          {waiting && pages?.offered.includes("people") ? (
            // data-rail-go: a press on a phone also closes the rail, as any row that goes somewhere does.
            <button type="button" data-rail-go="" data-settings-row="" data-menu-waiting="" onClick={() => (shut(), pages.open("people"))} className={ROW}>
              <span className="min-w-0 flex-1">{waitWords(waiting)}</span>
            </button>
          ) : null}
          <div role="group" aria-label="Theme" className="flex items-center gap-2 px-2 py-1 text-sm">
            <span className="min-w-0 flex-1">Theme</span>
            <span className="flex rounded-full border border-border-2 p-px">
              {ORDER.map((m) => (
                <button key={m} type="button" aria-pressed={m === mode} aria-label={MODES[m]} title={MODES[m]} onClick={() => onMode(m)} className={`wx-btn grid size-6 place-items-center rounded-full ${m === mode ? "bg-rail-border" : "hover:bg-bg-2"}`}>
                  <Drawn what={m} />
                </button>
              ))}
            </span>
          </div>
          <a href={LINKS.home} target="_blank" rel="noreferrer" className={ROW}>
            <span className="min-w-0 flex-1">Home page</span>
            <Drawn what="home" />
          </a>
          <a href={LINKS.docs} target="_blank" rel="noreferrer" className={ROW}>
            <span className="min-w-0 flex-1">Docs</span>
            <Drawn what="docs" />
          </a>
          {here.out ? (
            <button type="button" disabled={busy} onClick={() => leave(() => void signOut())} className={ROW}>
              <span className="min-w-0 flex-1">{busy ? "Signing out…" : "Sign out"}</span>
              <Drawn what="out" />
            </button>
          ) : null}
          {why ? (
            <p role="alert" className="m-0 px-2 py-1 text-xs">
              {why}
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="flex items-center gap-1">
        <button
          ref={row}
          type="button"
          data-rail-who=""
          aria-expanded={open}
          aria-controls={open ? `${id}-menu` : undefined}
          aria-label={`${here.name}. Your menu${waiting ? `. ${waitWords(waiting)}` : ""}`}
          onClick={() => (open ? shut() : setOpen(true))}
          className="wx-btn flex min-w-0 flex-1 items-center gap-2 rounded-sm px-2 py-1 text-left text-sm text-rail-text hover:bg-rail-border"
        >
          <span aria-hidden="true" className="block shrink-0 bg-current" style={MARK_STYLE} />
          <span className="min-w-0 flex-1 truncate">{here.name}</span>
          {/* A count, as the rail's own rows have, so a narrow rail has room for the name. Its words are in the button's name, and in the menu. */}
          {waiting ? <Count n={waiting} says={WAITS} /> : null}
          <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full border border-border-2">
            <svg viewBox="0 0 16 16" className="size-4" fill="currentColor">
              <path d="M3.5 6.9a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2ZM8 6.9a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2ZM12.5 6.9a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2Z" />
            </svg>
          </span>
        </button>
        {here.signIn ? (
          <button type="button" onClick={here.signIn} className="wx-btn shrink-0 rounded-sm bg-text px-2 py-1 text-sm text-bg">
            Sign in
          </button>
        ) : null}
      </div>
    </div>
  );
}
