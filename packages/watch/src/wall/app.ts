// The pit wall on a terminal. It puts page.ts's cells there, asks live.ts to read, and takes the keys. It can give no yes: nothing here, and
// nothing it is handed, writes. Like the race's app.ts it knows the framework, tui, and nothing else of the pit wall does.
import { createTestApp, runApp, text, type AppOptions, type Frame, type StyleInput } from "tui";

import { depthOf, hex, lookFor, nextFrame, runsOf, WAIT_MS } from "../app.ts";
import { briefFits, drawBrief, PRINT_MS } from "../brief/page.ts";
import { canWrite, drawConnect, type ConnectShown, type Wrote } from "../connect/page.ts";
import {INTRO_MS, OUTRO_MS, curtainPage} from "../curtain.ts";
import { LOOKS, type LookName } from "../looks.ts";
import { Page, tooSmall } from "../page.ts";
import { drawSign, inTurn, type Where } from "../sign/page.ts";
import { wallAt } from "./day.ts";
import { Live, READ_MS, type Source } from "./live.ts";
import { chrome, colorAt, drawWall, FRESH_MS, wallMoves } from "./page.ts";

export interface WallOptions {
  readonly source: Source;
  readonly madeUp: boolean;
  readonly look?: LookName | undefined;
  readonly still?: boolean | undefined;
  /** What to say where the asks cannot be read at all, such as a copy with no database. */
  readonly note?: string | undefined;
  /** The asks are not read at all. */
  readonly unread?: boolean | undefined;
  /** The Sign screen: where a yes is given, and what opens that page for a rule. It says whether it could. Absent: there is no such screen. */
  readonly sign?: { readonly where: Where; readonly open?: ((rule: string) => boolean) | undefined } | undefined;
  /** The Connect screen: what it shows, read as the screen opens and after a press, and what writes the entry it showed. */
  readonly connect?: { readonly shown: () => ConnectShown; readonly put?: ((app: string) => Wrote) | undefined } | undefined;
  /** A Lines on the web this window may read, once its person allows it. While it may not, the asks and the Brief are not read. */
  readonly remote?: Remote | undefined;
  /** Between two reads. The made-up day reads no database, so it may look more often. */
  readonly everyMs?: number | undefined;
}

/** What connects this window to a Lines on the web. The command hands it in: the screens open no page and keep nothing. */
export interface Remote {
  readonly host: string;
  readonly connected: () => boolean;
  /** Why it is not connected, where it was tried or was ended, in words fit to show. `wrong` where that is not what the person chose. */
  readonly said: () => { readonly words: string; readonly wrong: boolean } | null;
  /** Opens the Allow page, and settles when it is answered, stopped, or has waited long enough. It throws nothing: `said` says it. */
  readonly connect: (stop: AbortSignal) => Promise<void>;
  /** Takes the connection off this computer. */
  readonly forget: () => void;
}

type Env = Readonly<Record<string, string | undefined>>;
const ALWAYS = [["q", "quit"], ["l", "look"], ["m", "motion"]] as const;
/**
 * A key that is held comes as presses, and a terminal never says that it was let go. The first of them comes up to two seconds after the press,
 * by the slowest setting a system has, and then many a second. So of w, c and o the same key counts again only this long after its last one,
 * or after another key. A held w would else be its own second press, and write to a person's settings.
 */
export const HELD_MS = 2_000;
/** Paper turns black once as the screen changes. */
const TURN_MS = 120;

export function wallApp(options: WallOptions, live: Live, quit: () => void, { now = Date.now, plain = false, redraw = () => {}, next = (frame) => frame.animate() }: { readonly now?: () => number; readonly redraw?: () => void; readonly plain?: boolean; readonly next?: ReturnType<typeof nextFrame> } = {}): Pick<AppOptions, "view" | "keys"> {
  let look = options.look;
  let still = options.still ?? false;
  let opened: number | null = null;
  /** When the opening began, and when the close did. */
  let opening: number | null = null;
  let open = still;
  let closing: number | null = null;
  let screen: "wall" | "sign" | "brief" | "connect" = "wall";
  let applications: ConnectShown | null = null;
  let application = 0;
  let sure = false;
  let wrote: Wrote | null = null;
  let broad = 80;
  const { remote } = options;
  /** While the person is in their browser. */
  let waiting: AbortController | null = null;
  let takeOff = false;
  let lastKey: { readonly key: string; readonly at: number } | null = null;
  /** Whether a second press of that key would count by now. */
  const rested = () => lastKey === null || now() - lastKey.at >= HELD_MS;
  /** The app is left. Nothing waits for an Allow any more, so the prompt comes back at once. */
  const leave = () => {
    waiting?.abort();
    quit();
  };
  const unreadNow = () => (remote ? !remote.connected() : options.unread ?? false);
  const help = () => {
    if (!remote) return undefined;
    if (waiting) return { words: `Waiting for your Allow, in your browser at ${remote.host}. If your browser says Not connected, read why there. Press c to stop waiting.`, wrong: false };
    const said = remote.said();
    const first = `Your asks and your Brief are kept with your Lines at ${remote.host}. Press c to let this window read them. Your browser opens, and you press Allow there, signed in. It can read, and nothing else. Your browser asks you again each time it connects anew, such as on another computer. Disconnect, in Settings, Integrations, ends it on all of them.`;
    return said ?? { words: first, wrong: false };
  };
  /** Another source from here on, so it begins again. */
  const again = () => {
    live.reset();
    void live.read().then(redraw);
  };
  /** How far down the Brief is. */
  let far = 0;
  /** The rule the Sign screen shows, by name: the list may change its order under it. */
  let chosen: string | null = null;
  let openedFor: string | null = null;
  let turned: number | null = null;
  let landed: { readonly rule: string; readonly at: number } | null = null;
  const at = () => Math.max(0, inTurn(live.signs).findIndex((s) => s.id === chosen));
  const canOpen = () => options.sign?.where.kind === "page" && inTurn(live.signs)[at()]?.state === "waits";
  let tall = 24;
  const longer = () => (live.brief?.items.length ?? 0) > briefFits(tall);
  const has = (name: string) => name === "wall" || (name === "connect" ? options.connect !== undefined : options.sign !== undefined);
  const keysNow = (): (readonly [string, string])[] => {
    const own = screen === "sign" ? ([["↑↓", "rule"], ...(canOpen() ? [["o", "open"] as const] : [])] as const) : screen === "brief" && longer() ? ([["↑↓", "cards"]] as const) : screen === "connect" ? ([["↑↓", "application"], ...(applications && canWrite(applications, application) ? [["w", "write"] as const] : [])] as const) : [];
    const others = ([["wall", "1", "wall"], ["sign", "2", "sign"], ["brief", "3", "Brief"], ["connect", "4", "connect"]] as const).filter(([name]) => name !== screen && has(name)).map(([, key, what]) => [key, what] as const);
    const reads = !remote || (screen !== "wall" && screen !== "brief") ? [] : waiting ? ([["c", "stop"]] as const) : !remote.connected() ? ([["c", "connect"]] as const) : screen === "wall" ? ([["c", "disconnect"]] as const) : [];
    const all = [...others, ...own, ...reads, ...ALWAYS];
    // Where there is little room the arrows say enough by themselves, and the last screen has a shorter name.
    return broad >= 100 ? all : all.map(([key, what]) => [key, key === "↑↓" ? "" : key === "4" ? "apps" : what] as const);
  };
  /** What the keys asked for, done as the next frame is drawn: the framework's clock moves only with a frame, so a key at rest reads an old one. */
  const asked: ((time: number) => void)[] = [];
  return {
    view(frame: Frame) {
      const { columns, rows } = frame.rect;
      const { time } = frame;
      opened ??= time;
      [tall, broad] = [rows, columns];
      for (const act of asked.splice(0)) act(time);
      if (look === undefined) {
        frame.surfaceUsed = true;
        if (frame.background === null && time - opened < WAIT_MS) return next(frame);
        look = lookFor(frame.background);
      }
      const fits = tooSmall(columns, rows) === null;
      opening ??= time;
      if (time - opening >= INTRO_MS) open = true;
      const showing = fits && (!open || closing!==null);
      // The yes landed: the rule that was opened is signed now.
      const own = openedFor === null ? undefined : live.signs.find((s) => s.id === openedFor);
      if (own?.state === "signed") [landed, openedFor] = [{ rule: own.id, at: time }, null];
      const black = !showing && (look === "paper" && !still && turned !== null && time - turned < TURN_MS);
      const clock = now();
      const { ground, ink } = LOOKS[look];
      const base: StyleInput = fits ? { bg: hex(black ? ink : ground), ...(black && plain ? { inverse: true } : {}) } : {};
      for (let y = 0; y < rows; y++) text(frame, frame.rect.x, frame.rect.y + y, " ".repeat(columns), base);
      if (closing !== null && (!fits || time - closing >= OUTRO_MS)) return leave();
      if (black) return next(frame);
      const note = takeOff ? (rested() ? "c again takes this connection off this computer." : "Let go of c. In a moment, c again takes this connection off.") : live.trouble ? live.why ?? "The last read did not go through. It tries again." : remote?.connected() ? `Reading ${remote.host}` : options.note;
      // Looked at before the keys are named, since one of them hangs on it.
      if (screen === "connect") applications ??= options.connect!.shown();
      const how = { columns, rows, look, madeUp: options.madeUp, note, paused: live.paused, keys: keysNow() };
      let page: Page;
      const reveal=still||turned===null?1:Math.min(1,(time-turned)/620);
      let news = false;
      if (showing) page=curtainPage(columns,rows,LOOKS[look],plain,time-(closing??opening),closing!==null,options.madeUp?"A made-up day. No model is called.":"");
      else if (screen === "wall") page = drawWall(live.day, clock, { ...how, plain, still, live: !live.trouble, unread: unreadNow(), help: help() });
      else if (screen === "connect") {
        page = new Page(columns, rows);
        chrome(page, "Connect", clock, how);
        news=reveal<1;
        drawConnect(page, applications!, {reveal,columns, rows, look, chosen: application, sure: sure && (rested() ? "now" : "soon"), wrote });
      } else if (screen === "brief") {
        page = new Page(columns, rows);
        const printed = still || turned === null ? 1 : Math.min(1, (time - turned) / PRINT_MS);
        news = printed < 1;
        const color = (rule: string) => (live.day.rules.some((r) => r.id === rule && r.state === "signed") ? colorAt(live.day.rules, rule) : null);
        drawBrief(page, live.brief, { plain, columns, rows, look, from: far, printed, color, unread: unreadNow(), help: help()?.words });
        chrome(page, "The Brief", clock, how);
      } else {
        page = new Page(columns, rows);
        chrome(page, "Sign", clock, how);
        chosen ??= inTurn(live.signs)[0]?.id ?? null;
        const signedNow = landed !== null && landed.rule === chosen && time - landed.at < FRESH_MS;
        news=reveal<1||signedNow;
        drawSign(page, live.signs, {reveal, columns, rows, look, chosen: at(), where: options.sign!.where, opened: openedFor, landed: signedNow });
      }
      for (const { x, y, words, style } of runsOf(page))
        text(frame, frame.rect.x + x, frame.rect.y + y, words, { ...base, ...(style.fg ? { fg: hex(style.fg) } : {}), ...(style.bg ? { bg: hex(style.bg) } : {}), ...(style.bold ? { bold: true } : {}), ...(style.over ? { inverse: true } : {}) });
      // Until a second press counts, the screen says so, and it is drawn again the moment it does.
      if (showing || news || ((sure || takeOff) && !rested()) || (screen === "wall" && wallMoves(wallAt(live.day, clock), still))) next(frame);
    },
    keys(key, frame) {
      // The terminal's own word comes as a key too. It is no one's press, and it must not keep a window awake.
      if (["reply", "focus", "blur", "mouse", "paste"].includes(key.name)) return false;
      if(key.ctrl && key.name==="char" && key.text.toLowerCase()==="c"){leave();return true;}
      if (key.ctrl) return false;
      const typed = key.name === "char" && !key.alt ? key.text.toLowerCase() : "";
      const woke = live.key();
      const name = typed || key.name;
      const held = ["w", "c", "o"].includes(typed) && lastKey?.key === name && !rested();
      lastKey = { key: name, at: now() };
      if (held && open && closing === null) return true;
      // In the close any key leaves at once, and so does q in the opening, or with less motion.
      if (closing !== null || (typed === "q" && (still || !open))) {
        leave();
        return true;
      }
      // Any other key in the opening skips it, and the key that wakes it from its pause does nothing else.
      if (!open) open = true;
      else if (typed === "q") asked.push((time) => (closing = time));
      else if (!woke) {
        // A second press of the same key writes, and any other takes the first one back.
        const second = sure && typed === "w";
        sure = false;
        const off = takeOff && typed === "c";
        takeOff = false;
        if (typed === "c" && remote && (screen === "wall" || screen === "brief")) {
          if (waiting) waiting.abort();
          else if (!remote.connected()) {
            waiting = new AbortController();
            void remote.connect(waiting.signal).finally(() => {
              waiting = null;
              // It comes back to a window that a person is at.
              live.key();
              if (remote.connected()) again();
              redraw();
            });
          } else if (off) {
            remote.forget();
            again();
          } else if (screen === "wall") takeOff = true;
        } else if (typed === "l") look = look === "paper" ? "night" : "paper";
        else if (typed === "m") still = !still;
        else if (typed === "1" || typed === "2" || typed === "3" || typed === "4") {
          const to = (["wall", "sign", "brief", "connect"] as const)[Number(typed) - 1]!;
          // It is looked at again each time it is opened.
          if (to === "connect") [applications, wrote] = [null, null];
          if (to !== screen && has(to)) asked.push((time) => void ([screen, turned] = [to, time]));
        } else if (screen === "sign" && (key.name === "up" || key.name === "down")) {
          const listed = inTurn(live.signs);
          chosen = listed[Math.min(listed.length - 1, Math.max(0, at() + (key.name === "up" ? -1 : 1)))]?.id ?? null;
        } else if (screen === "brief" && (key.name === "up" || key.name === "down")) {
          far = Math.max(0, Math.min((live.brief?.items.length ?? 0) - briefFits(tall), far + (key.name === "up" ? -1 : 1)));
        } else if (screen === "connect" && (key.name === "up" || key.name === "down")) {
          application = Math.max(0, Math.min((applications?.apps.length ?? 1) - 1, application + (key.name === "up" ? -1 : 1)));
        } else if (screen === "connect" && typed === "w" && applications && canWrite(applications, application)) {
          if (!second) sure = true;
          else if (options.connect?.put) {
            wrote = options.connect.put(applications.apps[application]!.id);
            applications = options.connect.shown();
          }
        } else if (screen === "sign" && typed === "o" && canOpen()) {
          const { id } = inTurn(live.signs)[at()]!;
          // It opens a page, with the rule's name in the address, and that is all it does.
          if (options.sign?.open?.(id)) openedFor = id;
        }
      }
      frame.redraw();
      return true;
    },
  };
}

/** Shows the pit wall until the person leaves. Returns the code the command ends with. `terminal` is a test's own. */
export async function watchWall(options: WallOptions, env: Env = process.env, terminal: Pick<AppOptions, "input" | "output"> = {}): Promise<number> {
  const colors = depthOf(env);
  const live = new Live(options.source, Date.now);
  // It opens with what there is, so nothing that was there before comes as news.
  await live.read();
  const app = runApp({ ...wallApp(options, live, () => setImmediate(app.stop), { redraw: () => app.redraw(), plain: colors === "none", next: nextFrame(process.platform) }), colors, ...terminal });
  const heart = setInterval(() => void live.read().then((changed) => { if (changed) app.redraw(); }), options.everyMs ?? READ_MS);
  try {
    return await app.done();
  } finally {
    clearInterval(heart);
  }
}

/** The same app with no terminal and a clock of the test's own. `pass` moves the time on, reading as the heart would. */
export async function wallTest(options: WallOptions, how: { readonly columns: number; readonly rows: number; readonly from: number; readonly colors?: ReturnType<typeof depthOf>; readonly opening?: boolean }) {
  let [at, left] = [how.from, false];
  const live = new Live(options.source, () => at);
  await live.read();
  const app = createTestApp({ ...wallApp(options, live, () => (left = true), { redraw: () => app.frame.redraw(), now: () => at, plain: how.colors === "none" }), colors: how.colors ?? "truecolor", columns: how.columns, rows: how.rows });
  const pass = async (ms: number) => {
    const every = options.everyMs ?? READ_MS;
    for (const end = at + ms; at < end; ) {
      const step = Math.min(every, end - at);
      at += step;
      if (step === every && (await live.read())) app.frame.redraw();
    }
    app.frame.redraw();
    app.advance(1);
  };
  // Past the opening, unless it is what is looked at.
  app.advance(1);
  if (!how.opening) app.advance(INTRO_MS);
  return { app, live, pass, left: () => left };
}
