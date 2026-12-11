// "Signing in to Lines", for Nate's eye: three things to pick, three variants of each, drawn side by side. Nate's rule, Dec 10,
// 9:59 p.m., is in scripts/review.mjs, which makes this one file that opens by itself. Nothing here is real or runs: each
// screen is a picture, drawn with Lines' own look and the base's own buttons, tags, and notices.
import { Button, Notice, Tag } from "@wxbase/ui";
import { type CSSProperties, type ReactNode, StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";

import { MARK } from "../src/page.ts";
import "./variants.css";

// Lines' look, and the system's light or dark, as the workbench starts.
const dark = matchMedia("(prefers-color-scheme: dark)");
const follow = () => {
  document.documentElement.dataset["mode"] = dark.matches ? "dark" : "light";
};
document.documentElement.dataset["look"] = "lines";
dark.addEventListener("change", follow);
follow();

/* ---- The drawn screens ---- */

const MARK_STYLE: CSSProperties = { maskImage: `url("${MARK}")` };
const Mark = ({ big = false }: { big?: boolean }) => <span aria-hidden="true" className={big ? "rv-mark rv-mark-big" : "rv-mark"} style={MARK_STYLE} />;

type Drawn = { id: string; says: string; shape: string; state?: string };
const LABEL: readonly Drawn[] = [
  { id: "area", says: "Pick the part of eve this GitHub issue is about. Pick another-area only when no named area fits.", shape: "Pick one of 11" },
  { id: "priority", says: "Pick how urgent this GitHub issue is.", shape: "Pick one of 3" },
  { id: "type", says: "Pick the one label that best fits this GitHub issue.", shape: "Pick one of 3" },
];
const FLAG: readonly Drawn[] = [{ id: "has-proof", says: "Pick whether an attachment to this GitHub issue shows the problem the issue reports. An issue that reports no problem does not show one.", shape: "Yes or no", state: "Accepted" }];

function Row({ rule, admin }: { rule: Drawn; admin: boolean }) {
  return (
    <li className="rv-row">
      <div className="rv-row-head">
        <span className="rv-row-name">
          <span className="wx-opens">{rule.id}</span>
        </span>
        <Tag>{rule.shape}</Tag>
        <Tag tone="good">{rule.state ?? "Signed"}</Tag>
      </div>
      <p className="rv-soft">{rule.says}</p>
      <div className="rv-row-foot">
        <span className="rv-tiny">New issues · github · triage</span>
        {admin ? (
          <span className="rv-buttons">
            <Button>Copy to project</Button>
            <Button>Turn off</Button>
            <Button>Undo</Button>
          </span>
        ) : null}
      </div>
    </li>
  );
}

/** The line above the rules, as Rules draws it. */
function Line({ says, press }: { says: string; press: string }) {
  return (
    <div className="rv-line">
      <p className="rv-soft">{says}</p>
      <Button>{press}</Button>
    </div>
  );
}
const VISITOR_LINE = <Line says="You can read these rules here. Only this Lines' admins can change one." press="Sign in" />;

const RailRow = ({ glyph, on = false, children }: { glyph: string; on?: boolean; children: string }) => (
  <span className="rv-rail-row" data-on={on ? "" : undefined}>
    <span className="rv-glyph">{glyph}</span>
    {children}
  </span>
);

type RulesProps = { admin?: boolean; line?: ReactNode; bar?: ReactNode; notice?: ReactNode; foot?: ReactNode; over?: ReactNode };
/** Rules, in the workbench, as it is drawn today. */
function Rules({ admin = false, line, bar, notice, foot, over }: RulesProps) {
  return (
    <>
      <div className="rv-app">
        <div className="rv-rail">
          <span className="rv-brand">
            <Mark />
            <span>
              <b>Lines</b>
              <span className="rv-tiny">eve's issues</span>
            </span>
          </span>
          <RailRow glyph="!">Needs you</RailRow>
          <b className="rv-rail-title">Places</b>
          <RailRow glyph="•" on>
            Rules
          </RailRow>
          <b className="rv-rail-title">Pinned</b>
          <span className="rv-rail-none">
            Nothing yet.<span className="rv-wide"> What you pin shows here.</span>
          </span>
          <b className="rv-rail-title">Current work</b>
          <span className="rv-rail-none">Nothing yet.</span>
          <hr />
          <RailRow glyph="⚙">Settings</RailRow>
          {foot}
        </div>
        <div className="rv-main">
          <div className="rv-top">
            <span className="rv-crumb">Lines / Rules</span>
            <span className="rv-soft">⌕ Find anything</span>
          </div>
          <div className="rv-glance rv-wide">▸ Open the glance</div>
          <div className="rv-panel">
            <div className="rv-owned">Rules, owned by Lines.</div>
            {bar}
            <div className="rv-body">
              <div className="rv-rules">
                {notice}
                <div className="rv-title">
                  <span>
                    <b>Rules</b>
                    <span className="rv-soft">4 rules, by project, then rule type</span>
                  </span>
                  <Button>Filter</Button>
                  {admin ? <Button tone="primary">New rule</Button> : null}
                </div>
                {line}
                <div className="rv-section">
                  <span className="rv-soft">▾</span>
                  <b>Eve</b>
                  <span className="rv-soft">4 rules</span>
                </div>
                {[{ kind: "Label", rules: LABEL }, { kind: "Flag", rules: FLAG }].map(({ kind, rules }) => (
                  <div key={kind}>
                    <b className="rv-kind">{kind}</b>
                    <ul className="rv-rows">
                      {rules.map((r) => (
                        <Row key={r.id} rule={r} admin={admin} />
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="rv-dock">
            <span className="rv-ask">Ask, or hold the mic and talk</span>
            <Button tone="primary">Ask</Button>
          </div>
        </div>
        <div className="rv-work rv-wide">
          <span className="wx-upright">
            <b>Work</b> &nbsp; Nothing yet
          </span>
        </div>
      </div>
      {over}
    </>
  );
}

/** A page with one thing in its middle. */
const Alone = ({ children }: { children: ReactNode }) => <div className="rv-alone">{children}</div>;

const REFUSED = "Only this Lines' admins can sign in. Ask its owner to add you.";

/* ---- What there is to pick ---- */

type Letter = "A" | "B" | "C";
type Variant = { letter: Letter; name: string; good: string; cost: string; today?: boolean; lean?: string; door?: string; alt: string; screen: ReactNode };
type Group = { id: string; title: string; short: string; about: string; variants: readonly Variant[] };

const GROUPS: readonly Group[] = [
  {
    id: "sign-in",
    title: "The sign-in page",
    short: "Sign-in page",
    about: "Anyone can read the rules. This is how an admin gets from there to GitHub, to sign in.",
    variants: [
      {
        letter: "A",
        name: "No page",
        today: true,
        good: "One press goes to GitHub. The rules stay in view until then.",
        cost: "Nothing says GitHub is next, so the jump can surprise.",
        lean: "Most people who come here only read. This keeps sign-in out of their way.",
        alt: "Rules as a visitor reads it, with one line above the rules and a Sign in button.",
        screen: <Rules line={VISITOR_LINE} />,
      },
      {
        letter: "B",
        name: "Its own page",
        good: "It says what comes next. It has an address an owner can send to a new admin.",
        cost: "One more press each time, and the rules leave the screen.",
        alt: "An empty page with the Lines mark, Sign in to Lines, one plain line, and a Sign in with GitHub button in its middle.",
        screen: (
          <Alone>
            <Mark big />
            <b className="rv-big">Sign in to Lines</b>
            <p className="rv-soft">Admins sign in here to change a rule.</p>
            <Button tone="primary">Sign in with GitHub</Button>
          </Alone>
        ),
      },
      {
        letter: "C",
        name: "Card over Rules",
        good: "It says what comes next, and keeps your place in Rules.",
        cost: "One more press each time, and a card over rules anyone may read.",
        alt: "Rules, dimmed, with a card over it that says Sign in to Lines.",
        screen: (
          <Rules
            line={VISITOR_LINE}
            over={
              <div className="rv-scrim">
                <div className="rv-card">
                  <Mark />
                  <b className="rv-big">Sign in to Lines</b>
                  <p className="rv-soft">Admins sign in here to change a rule.</p>
                  <span className="rv-buttons">
                    <Button tone="primary">Sign in with GitHub</Button>
                    <Button tone="quiet">Not now</Button>
                  </span>
                </div>
              </div>
            }
          />
        ),
      },
    ],
  },
  {
    id: "refused",
    title: "The refused page",
    short: "Refused page",
    about: "GitHub knows this person, and Lines does not let them in. No variant says who the owner or the admins are.",
    variants: [
      {
        letter: "A",
        name: "Plain page",
        today: true,
        good: "Two sentences and a way back. Already built.",
        cost: "It has the browser's look, not Lines'. It does not say which account they came as.",
        alt: "A bare page in the browser's own type that says only this Lines' admins can sign in, with a link back to Lines.",
        screen: (
          <div className="rv-plain">
            <div>
              <b>Ask the owner</b>
              <p>{REFUSED}</p>
              <p>
                <span className="rv-plain-link">Back to Lines</span>
              </p>
            </div>
          </div>
        ),
      },
      {
        letter: "B",
        name: "Plain page, with the account",
        good: "Someone with two GitHub accounts sees which one they came as, and can switch.",
        cost: "A little more to build. It is drawn here in Lines' look, which A could take too.",
        lean: "The wrong account is the mistake a real admin makes. Only B shows it, and fixes it.",
        alt: "A quiet page in Lines' look that says the same, that they came as mallory, with Try another account and Back to Lines.",
        screen: (
          <Alone>
            <Mark big />
            <b className="rv-big">Ask the owner</b>
            <p className="rv-soft">{REFUSED}</p>
            <p className="rv-came">
              You came from GitHub as <Tag>mallory</Tag>
            </p>
            <span className="rv-buttons">
              <Button tone="primary">Try another account</Button>
              <Button>Back to Lines</Button>
            </span>
          </Alone>
        ),
      },
      {
        letter: "C",
        name: "Notice on Rules",
        good: "No dead end. They are back on the rules they can read.",
        cost: "Easy to miss. The line under it says nearly the same.",
        alt: "Rules as a visitor reads it, with a notice at the top that only this Lines' admins can sign in.",
        screen: <Rules line={VISITOR_LINE} notice={<Notice kind="warning">{REFUSED}</Notice>} />,
      },
    ],
  },
  {
    id: "header",
    title: "The signed-in header",
    short: "Header",
    about: "How an admin sees who they are, and where a change goes.",
    variants: [
      {
        letter: "A",
        name: "Line above the rules",
        today: true,
        good: "Whole sentences, so nothing needs explaining. Already built.",
        cost: "It grows. While Vercel deploys a change it gains a sentence, and the rules move down.",
        alt: "Rules, with a line above them: Signed in as ana. A change is saved in ana/lines, on main. A Sign out button ends it.",
        screen: <Rules admin line={<Line says="Signed in as ana. A change is saved in ana/lines, on main." press="Sign out" />} />,
      },
      {
        letter: "B",
        name: "Slim bar of tags",
        good: "Always one slim line. Only the last tag changes: Deploying, then Live.",
        cost: "Tags are short. A new admin must learn that they say who, repo, branch, and deploy.",
        lean: "It says more in less room, and after a change you know where to look.",
        alt: "Rules, with a slim bar at its very top: tags for ana, ana/lines, main, and Live, and Sign out at its end.",
        screen: (
          <Rules
            admin
            bar={
              <div className="rv-bar">
                <Tag>ana</Tag>
                <Tag>ana/lines</Tag>
                <Tag>main</Tag>
                <Tag tone="good">Live</Tag>
                <Button tone="quiet">Sign out</Button>
              </div>
            }
          />
        ),
      },
      {
        letter: "C",
        name: "Foot of the rail",
        good: "Who you are sits in the corner, where many apps put it. The rules get the room.",
        cost: "Who you are and where a change goes are in two places. Branch and deploy do not show.",
        door: "Needs a new door in WX, the shared base. Today Lines cannot put anything at the rail's foot.",
        alt: "Rules, with ana and Sign out at the foot of the left rail, and only ana/lines above the rules.",
        screen: (
          <Rules
            admin
            line={
              <p className="rv-saved">
                A change is saved in <Tag>ana/lines</Tag>
              </p>
            }
            foot={
              <span className="rv-foot">
                <b>ana</b>
                <Button>Sign out</Button>
              </span>
            }
          />
        ),
      },
    ],
  },
];

/* ---- The picks, kept on this device ---- */

const LETTERS: readonly Letter[] = ["A", "B", "C"];
type Picks = { picks: Record<string, Letter | undefined>; notes: Record<string, string | undefined> };
const KEPT = "lines-review-signing-in";

function read(): Picks {
  const got: Picks = { picks: {}, notes: {} };
  try {
    const kept = JSON.parse(localStorage.getItem(KEPT) ?? "{}") as { picks?: Record<string, unknown>; notes?: Record<string, unknown> };
    for (const { id } of GROUPS) {
      const note = kept.notes?.[id];
      got.picks[id] = LETTERS.find((l) => l === kept.picks?.[id]);
      if (typeof note === "string") got.notes[id] = note;
    }
  } catch {
    // Nothing kept, or nothing can be. The page starts fresh.
  }
  return got;
}
function keep(p: Picks): void {
  try {
    localStorage.setItem(KEPT, JSON.stringify(p));
  } catch {
    // This browser keeps nothing for a file. The picks still hold until the page is closed.
  }
}

function wordsOf({ picks, notes }: Picks): string {
  const said = GROUPS.map((g) => `${g.short}: ${picks[g.id] ?? "not picked yet"}.`);
  const noted = GROUPS.flatMap((g) => {
    const note = (notes[g.id] ?? "").trim().replace(/\s+/g, " ");
    return note ? [`${g.short}: ${/[.!?]$/.test(note) ? note : `${note}.`}`] : [];
  });
  return [...said, ...(noted.length ? [`Notes: ${noted.join(" ")}`] : [])].join(" ");
}

const BOX = "my-picks";
/** Copies, by the browser's own way, or the old one. False when neither may, with the words left selected. */
async function copy(words: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(words);
    return true;
  } catch {
    const box = document.getElementById(BOX);
    if (!(box instanceof HTMLTextAreaElement)) return false;
    box.focus();
    box.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    }
  }
}

/* ---- The page ---- */

const Picture = ({ v }: { v: Variant }) => (
  <div role="img" aria-label={v.alt}>
    <div inert className="rv-screen">
      {v.screen}
    </div>
  </div>
);

type Pick = (group: string, letter: Letter) => void;

function VariantView({ group, v, picked, onPick, onLarge }: { group: Group; v: Variant; picked: boolean; onPick: Pick; onLarge: () => void }) {
  const id = `${group.id}-${v.letter}`;
  return (
    <div className="rv-variant" data-picked={picked ? "" : undefined}>
      <div className="rv-head">
        <label className="rv-pick">
          <input type="radio" name={group.id} value={v.letter} checked={picked} aria-describedby={`${id}-words`} onChange={() => onPick(group.id, v.letter)} />
          <span>
            <b>{v.letter}</b> {v.name}
          </span>
        </label>
        {v.today ? <Tag>Today's</Tag> : null}
        {v.lean ? <Tag className="rv-lean">My lean</Tag> : null}
      </div>
      {/* A press on the picture picks it too. The radio above is the keyboard's way. */}
      <div className="rv-frame" onClick={() => onPick(group.id, v.letter)}>
        <Picture v={v} />
      </div>
      <div id={`${id}-words`} className="rv-words">
        <p>
          <b>Good</b> <span>{v.good}</span>
        </p>
        <p>
          <b>Costs</b> <span>{v.cost}</span>
        </p>
        {v.door ? (
          <p>
            <b className="rv-attn">WX</b> <span className="rv-attn">{v.door}</span>
          </p>
        ) : null}
        {v.lean ? (
          <p>
            <b>My lean</b> <span>{v.lean}</span>
          </p>
        ) : null}
      </div>
      <div className="rv-large">
        <Button aria-label={`See ${group.short.toLowerCase()} ${v.letter} at full size`} onClick={onLarge}>
          See it full size
        </Button>
      </div>
    </div>
  );
}

/** One variant, as large as a real screen, and its group's other two a press away. */
function Large({ group, letter, picked, onLetter, onPick, onShut }: { group: Group; letter: Letter; picked: Letter | undefined; onLetter: (l: Letter) => void; onPick: Pick; onShut: () => void }) {
  const v = group.variants.find((x) => x.letter === letter);
  if (!v) return null;
  return (
    <dialog
      aria-label={`${group.short}, full size`}
      className="rv-dialog"
      onClose={onShut}
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
    >
      <div className="rv-dialog-head">
        <b>{group.short}</b>
        <span className="rv-buttons" role="group" aria-label="Which one to look at">
          {LETTERS.map((l) => (
            <Button key={l} aria-pressed={l === letter} aria-label={`Look at ${l}`} className={l === letter ? "rv-on" : ""} onClick={() => onLetter(l)}>
              {l}
            </Button>
          ))}
        </span>
        <span className="rv-dialog-name">{v.name}</span>
        <Button tone="primary" disabled={picked === letter} onClick={() => onPick(group.id, letter)}>
          {picked === letter ? `${letter} is picked` : `Pick ${letter}`}
        </Button>
        <Button onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Close</Button>
      </div>
      <div className="rv-frame">
        <Picture v={v} />
      </div>
    </dialog>
  );
}

function Page() {
  const [mine, setMine] = useState(read);
  const [large, setLarge] = useState<{ group: Group; letter: Letter } | null>(null);
  const [told, setTold] = useState("");
  const change = (next: Picks) => {
    setMine(next);
    setTold("");
    keep(next);
  };
  const pick: Pick = (group, letter) => change({ ...mine, picks: { ...mine.picks, [group]: letter } });
  const words = wordsOf(mine);
  const press = async () => {
    const copied = await copy(words);
    setTold(copied ? "Copied" : "Your browser would not copy. The words are in the box below: copy them by hand.");
  };
  return (
    <main className="rv-page">
      <header className="rv-intro">
        <Mark />
        <h1>Signing in to Lines</h1>
        <p>Three things need your pick. Pick one in each row, then copy your picks at the end.</p>
        <p className="rv-soft">The names are made up: ana is an admin, and mallory is not.</p>
      </header>
      {GROUPS.map((g, i) => (
        <section key={g.id} className="rv-group">
          <div className="rv-group-head">
            <h2 id={g.id}>
              {i + 1}. {g.title}
            </h2>
            <p className="rv-soft">{g.about}</p>
          </div>
          <div role="radiogroup" aria-labelledby={g.id} className="rv-variants">
            {g.variants.map((v) => (
              <VariantView key={v.letter} group={g} v={v} picked={mine.picks[g.id] === v.letter} onPick={pick} onLarge={() => setLarge({ group: g, letter: v.letter })} />
            ))}
          </div>
        </section>
      ))}
      <section className="rv-group" aria-labelledby="picks">
        <div className="rv-group-head">
          <h2 id="picks">Your picks</h2>
          <p className="rv-soft">Notes are yours to leave or skip.</p>
        </div>
        <div className="rv-notes">
          {GROUPS.map((g) => (
            <label key={g.id}>
              <span>
                <b>{g.short}</b> <span className="rv-soft">{mine.picks[g.id] ? `${mine.picks[g.id]} is picked` : "Not picked yet"}</span>
              </span>
              <textarea rows={3} placeholder="A note, if you have one" value={mine.notes[g.id] ?? ""} onChange={(e) => change({ ...mine, notes: { ...mine.notes, [g.id]: e.target.value } })} />
            </label>
          ))}
        </div>
        <div className="rv-copy">
          <div className="rv-buttons">
            <Button tone="primary" onClick={() => void press()}>
              Copy my picks
            </Button>
            <span role="status">{told}</span>
          </div>
          <label>
            <span className="rv-soft">What it copies</span>
            <textarea id={BOX} readOnly rows={3} value={words} />
          </label>
        </div>
      </section>
      {large ? <Large group={large.group} letter={large.letter} picked={mine.picks[large.group.id]} onLetter={(letter) => setLarge({ group: large.group, letter })} onPick={pick} onShut={() => setLarge(null)} /> : null}
    </main>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("The review page has no root element.");
createRoot(root).render(
  <StrictMode>
    <Page />
  </StrictMode>,
);
