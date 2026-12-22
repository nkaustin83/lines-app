// The race runner for the terminal framework, tui, pinned at 0.5.3. It puts page.ts's cells on the terminal, at the moment scene.ts
// says it is, and takes the keys. The framework is a Vercel Labs experiment and will change, so nothing else here leans on it. It is
// loaded when someone types `lines watch` at a keyboard, and never before. It calls no model, reads no file and writes none.
import { colorDepthOf, createTestApp, runApp, text, type AppOptions, type Frame, type StyleInput } from "tui";

import { INTRO_MS, OUTRO_MS, curtainPage } from "./curtain.ts";
import { TRACKS } from "./copied/lap-tracks.ts";
import { illustration } from "./demo.ts";
import { createStage, type CameraMode } from "./stage.ts";
import { filled } from "./carbon.ts";
import { racePage } from "./race-page.ts";
import { LOOKS, type LookName } from "./looks.ts";
import { trackFor, tooSmall, Page, type Style } from "./page.ts";
import { replayOf } from "./replay.ts";
import { OUT_MS } from "./scene.ts";
import { planOf } from "./staging.ts";
import type { RaceRun } from "@eve-lines/race/run";

/** How long the first frame waits to hear the terminal's background, at the most. A terminal that never says is drawn at Night. */
export const WAIT_MS = 120;
/** One black flash, as paper makes when it turns, on opening and when the look changes to Paper. */
export const FLASH_MS = 120;

export interface WatchOptions {
  readonly run: RaceRun;
  readonly madeUp: boolean;
  /** Where the race is kept, as a person would read it. */
  readonly kept: string;
  readonly date: string;
  readonly look?: LookName | undefined;
  readonly still?: boolean | undefined;
  /**
   * Start in Squares with `lines watch --blocks`. B toggles between Dots
   * and Squares. The colour track uses two independently coloured halves.
   * The small circuit, curtains and monochrome art retain their octants.
   */
  readonly blocks?: boolean | undefined;
}

type Env = Readonly<Record<string, string | undefined>>;

/**
 * How many colors to draw in. NO_COLOR always wins, and then whatever the terminal says of itself. Windows Terminal draws every color and
 * says so nowhere: it sets WT_SESSION alone, and the framework would take it for 16. Tried on Nate's, Dec 19, 2026.
 */
export function depthOf(env: Env): ReturnType<typeof colorDepthOf> {
  if (env["NO_COLOR"]) return "none";
  return env["WT_SESSION"] && !env["COLORTERM"] ? "truecolor" : colorDepthOf({ ...env });
}

/** Paper on a light background, and Night on a dark one, or on one that never said. */
export function lookFor(background: string | null): LookName {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(background ?? "");
  if (!hex) return "night";
  const [r, g, b] = hex.slice(1).map((part) => parseInt(part, 16)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 127 ? "paper" : "night";
}

export const hex = (color: string) => color as `#${string}`;

/** A screen's cells as pieces of text: side by side, in one style. */
export function* runsOf({
  cells,
  columns,
}: Page): Generator<{ readonly x: number; readonly y: number; readonly words: string; readonly style: Style }> {
  let i = 0;
  while (i < cells.length) {
    const first = cells[i];
    if (!first) {
      i++;
      continue;
    }
    const [x, y] = [i % columns, Math.floor(i / columns)];
    let words = "";
    for (
      let cell = cells[i];
      cell &&
      Math.floor(i / columns) === y &&
      cell.fg === first.fg &&
      cell.bg === first.bg &&
      cell.bold === first.bold &&
      cell.over === first.over;
      cell = cells[++i]
    )
      words += cell.ch;
    yield { x, y, words, style: first };
  }
}

/** The least time between two frames that Lines asks for itself, and the frames a second that makes at the most. */
export const LEAST_GAP_MS = 12;
/**
 * Asks for the next frame. The framework waits 16.7 ms after each, and Windows' clock moves in steps of 15.6: so each wait misses one step
 * and takes the next, and the motion runs at 32 frames a second. There, the very next step is asked for instead, which is 64. Where the clock
 * is finer than that, a frame that would come too soon waits for another step. Elsewhere the framework's own wait is right. Measured on
 * Nate's machine, Dec 20, 2026.
 */
export function nextFrame(platform: string): (frame: Pick<Frame, "animate" | "redraw">) => void {
  if (platform !== "win32") return (frame) => frame.animate();
  let waiting: ReturnType<typeof setTimeout> | null = null;
  return (frame) => {
    if (waiting !== null) return;
    const from = performance.now();
    const step = () => {
      if (performance.now() - from < LEAST_GAP_MS) waiting = setTimeout(step, 1);
      else {
        waiting = null;
        frame.redraw();
      }
    };
    waiting = setTimeout(step, 1);
  };
}

const cameras: CameraMode[] = ["director", "circuit", "chase", "focus"];
const wrap = (n: number, m: number) => ((n % m) + m) % m;
const speeds = [0.5, 1, 1.5, 2];

/** The app, but for its terminal: what it draws, and what each key does. `quit` is the terminal's to give. */
export function watchApp(
  options: WatchOptions,
  quit: () => void,
  {
    plain = false,
    next = (frame) => frame.animate(),
  }: { readonly plain?: boolean; readonly next?: ReturnType<typeof nextFrame> } = {},
): Pick<AppOptions, "view" | "keys"> {
  const source =
    options.madeUp && options.kept === "packages/shapes/examples/race.made-up.json" ? illustration(options.run) : options.run;
  const plan = planOf(replayOf(source));
  const illustrated = source !== options.run && plan.turns.length === 5;
  // Dots and Squares share the replay clock. Each keeps its own drawing buffers.
  const drawings: [ReturnType<typeof racePage> | null, ReturnType<typeof racePage> | null] = [null, null];
  const drawing = (squares: boolean) => (drawings[squares ? 1 : 0] ??= racePage(options, plan, createStage(plan, illustrated, !squares)));
  const stage = createStage(plan, illustrated, true);
  drawings[0] = racePage(options, plan, stage);
  let flash: number | null = null;
  let look = options.look,
    reduced = !!options.still;
  let at = reduced ? 0 : -OUT_MS,
    playing = true,
    speed = 1,
    selected = 0,
    stacked = false,
    blocks = !!options.blocks;
  let camera: CameraMode = "director";
  let index = illustrated ? 0 : Math.max(0, TRACKS.indexOf(trackFor(options.run)));
  let opened: number | null = null,
    curtain: number | null = null,
    started = reduced,
    closing: number | null = null,
    previous: number | null = null,
    leaving = false;
  const pending: string[] = [];
  let oldKey: string | undefined, oldPage: Page | undefined;
  function leave() {
    if (leaving) return;
    leaving = true;
    quit();
  }
  /** The moment on the screen. In less motion it goes on by the half second, and the board stands between. */
  const shownAt = () => (reduced && playing ? Math.floor(at / 500) * 500 : at);
  function restart() {
    at = reduced ? 0 : -OUT_MS;
    playing = true;
  }
  function act(key: string, now: number) {
    if (closing !== null) return leave();
    if (key === "q") {
      if (!started || reduced) return leave();
      closing = now;
      return;
    }
    if (!started) {
      started = true;
      return;
    }
    switch (key) {
      case "r":
        index = wrap(index + 1, TRACKS.length);
        restart();
        break;
      case " ":
      case "space":
        if (at >= stage.duration) restart();
        else playing = !playing;
        break;
      case "c":
        if (reduced && camera === "director") {
          camera = "chase";
          break;
        }
        camera = cameras[(cameras.indexOf(camera) + 1) % cameras.length];
        break;
      case "escape":
      case "d":
        camera = "director";
        break;
      case "left":
      case "right":
        index = wrap(index + (key === "left" ? -1 : 1), TRACKS.length);
        break;
      case "up":
      case "down": {
        // One row up or down the board as it stands now, and round at its ends. The race's file has an order of its own.
        const board = stage.boardAt(shownAt());
        selected = board[wrap(board.indexOf(selected) + (key === "up" ? -1 : 1), board.length)]!;
        camera = "focus";
        break;
      }
      case "p": {
        const pass = stage.moves.find((m) => m.time > at + 1750) ?? stage.moves[0];
        if (pass) {
          camera = "director";
          at = Math.max(0, pass.time - (reduced ? 0 : 1630));
          playing = !reduced;
        }
        break;
      }
      case "l":
        look = look === "night" ? "paper" : "night";
        if (look === "paper" && !reduced) flash = now;
        break;
      case "m":
        reduced = !reduced;
        flash = null;
        at = Math.max(0, at);
        break;
      case "t":
        stacked = !stacked;
        break;
      case "b":
        blocks = !blocks;
        break;
      case "=":
      case "+":
        speed = speeds[Math.min(speeds.length - 1, speeds.indexOf(speed) + 1)];
        break;
      case "-":
        speed = speeds[Math.max(0, speeds.indexOf(speed) - 1)];
        break;
      default:
        if (/^[1-9]$/.test(key) && Number(key) <= plan.grid.length) {
          const id = Number(key) - 1;
          camera = camera === "focus" && selected === id ? "director" : "focus";
          selected = id;
        }
    }
  }
  function view(frame: Frame) {
    if (leaving) return;
    const { columns, rows, x, y } = frame.rect;
    const now = frame.time;
    opened ??= now;
    if (!look) {
      frame.surfaceUsed = true;
      if (frame.background === null && now - opened < WAIT_MS && !pending.length) return next(frame);
      look = lookFor(frame.background);
    }
    curtain ??= now;
    if (started && playing && previous !== null && closing === null) {
      at = Math.min(stage.duration, at + (now - previous) * speed);
      if (at >= stage.duration) playing = false;
    }
    previous = now;
    if (!started && now - curtain >= INTRO_MS) started = true;
    for (const key of pending.splice(0)) act(key, now);
    if (leaving) return;
    const small = tooSmall(columns, rows);
    if (closing !== null && (small || now - closing >= OUTRO_MS)) return leave();
    const palette = LOOKS[look];
    const black = flash !== null && now - flash < FLASH_MS && closing === null;
    const base: StyleInput = small
      ? {}
      : { bg: hex(black ? palette.ink : palette.ground), ...(black && plain ? { inverse: true } : {}) };
    for (let row = 0; row < rows; row++) text(frame, x, y + row, " ".repeat(columns), base);
    if (black) return next(frame);
    if (!small && (!started || closing !== null)) {
      paint(
        curtainPage(
          columns,
          rows,
          palette,
          plain,
          now - (closing ?? curtain),
          closing !== null,
          options.madeUp ? "A made-up race. No model is called." : "No model is called.",
        ),
      );
      return next(frame);
    }
    const shown = shownAt();
    const key = [columns, rows, index, shown, look, camera, selected, reduced, playing, speed, stacked, blocks].join(":");
    if (!oldPage || key !== oldKey) {
      oldPage = drawing(blocks)({
        columns,
        rows,
        at: shown,
        look: palette,
        track: TRACKS[index],
        camera: reduced && camera === "director" ? "circuit" : camera,
        selected,
        reduced,
        playing,
        speed,
        stacked,
        blocks,
        plain,
      });
      oldKey = key;
    }
    paint(oldPage);
    function paint(page: Page) {
      for (const run of runsOf(page)) {
        const { fg, bg, bold, over } = run.style;
        text(frame, x + run.x, y + run.y, blocks ? filled(run.words) : run.words, {
          ...base,
          ...(fg ? { fg: hex(fg) } : {}),
          ...(bg ? { bg: hex(bg) } : {}),
          ...(bold ? { bold: true } : {}),
          ...(over ? { inverse: true } : {}),
        });
      }
    }
    if (playing) next(frame);
  }
  const keys: NonNullable<AppOptions["keys"]> = (key, frame) => {
    if (key.ctrl && key.name === "char" && key.text.toLowerCase() === "c") {
      leave();
      return true;
    }
    if (key.ctrl || key.alt || ["reply", "focus", "blur", "paste", "mouse"].includes(key.name)) return false;
    const k = key.name === "char" ? key.text.toLowerCase() : key.name;
    if (closing !== null || (k === "q" && (!started || reduced))) {
      leave();
      return true;
    }
    pending.push(k);
    frame.redraw();
    return true;
  };
  return { view, keys };
}

/**
 * Replays a kept race on the terminal until the person leaves. Returns the code the command ends with. The app stops after the drawing or
 * the key that asked for it, never inside it: the framework draws one last time as it stops, and that drawing asks again. `terminal` is a
 * test's own.
 */
export async function watch(
  options: WatchOptions,
  env: Env = process.env,
  terminal: Pick<AppOptions, "input" | "output"> = {},
): Promise<number> {
  const colors = depthOf(env);
  const app = runApp({
    ...watchApp(options, () => setImmediate(app.stop), {
      plain: colors === "none",
      next: nextFrame(process.platform),
    }),
    colors,
    ...terminal,
  });
  return await app.done();
}

/** The same app with no terminal, for a test: press, screen, cell, advance, resize. */
export function watchTest(
  options: WatchOptions,
  how: {
    readonly columns: number;
    readonly rows: number;
    readonly background?: string;
    readonly colors?: ReturnType<typeof colorDepthOf>;
  },
) {
  let left = false;
  const app = createTestApp({
    ...watchApp(options, () => (left = true), { plain: how.colors === "none" }),
    colors: "truecolor",
    ...how,
  });
  return { app, left: () => left };
}
