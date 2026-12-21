// Terminal layout for both colour renderers and the monochrome fallback.
import { Page, cut, wrap, nameOf, codesOf, tooSmall, type Style } from "./page.ts";
import { placeColor, carColor } from "./looks.ts";
import { proposes } from "@eve-lines/race/words";
import { OUT_MS } from "./scene.ts";
import type { Plan } from "./staging.ts";
import type { WatchOptions } from "./app.ts";
import type { createStage, FrameOptions } from "./stage.ts";
import { paint } from "./carbon.ts";
interface Screen extends Required<Omit<FrameOptions, "dots">> {
  playing: boolean;
  speed: number;
  plain: boolean;
  stacked: boolean;
  /** Squares, and not braille: the key bar names the other. */
  blocks: boolean;
}

const two = (n: number) => String(n).padStart(2, "0");
const clock = (ms: number) => {
  const n = Math.max(0, Math.round(ms));
  return two(Math.floor(n / 60000)) + ":" + two(Math.floor(n / 1000) % 60) + "." + String(n % 1000).padStart(3, "0");
};
/** A name cut in its middle, so two that differ at the end still do. */
const ends = (s: string, n: number) => ([...s].length <= n ? s : n < 8 ? cut(s, n) : [...s].slice(0, Math.ceil((n - 1) / 2)).join("") + "…" + [...s].slice(-Math.floor((n - 1) / 2)).join(""));
const many = (n: number, what: string) => n + " " + what + (n === 1 ? "" : "s");
const failures = (n: number, word: string) => (n ? n + " " + word : "");
const safe = (s: string) => String(s).replace(/[\p{Cc}\p{Cf}]/gu, "");
export function racePage(options: WatchOptions, plan: Plan, stage: ReturnType<typeof createStage>) {
  const { run, kept, madeUp } = options;
  const models = run.models.map((m) => safe(m.id));
  const names = models.map((m) => nameOf(m, models));
  const codes = codesOf(models).map((m) => m.toUpperCase());
  /** What a model is called in a sentence. A code that is a number, as 16 is of jev-1.16.0, would read as a place or a count. */
  const called = (id: number) => (/^\d+$/.test(codes[id]) ? cut(names[id], 24) : codes[id]);
  const date = options.date;
  const mostFailed = Math.max(0, ...plan.replay.lanes.map((lane) => lane.failed.at(-1) ?? 0));
  const readable = madeUp ? "A made-up race. No model is called." : "No model is called.";
  const boardChanges = plan.board.map((change, i) => {
    const before = plan.board[i - 1]?.order ?? plan.grid;
    const slot = change.order.findIndex((id, j) => before[j] !== id);
    return { time: stage.filmTime(change.at), slot, id: change.order[slot], other: before[slot] };
  });
  return ({ columns, rows, look, track, at, camera, selected, playing, speed, reduced, plain, stacked, blocks }: Screen) => {
    const page = new Page(columns, rows);
    const small = tooSmall(columns, rows);
    if (small) {
      wrap(small, Math.max(1, columns)).forEach((line, y) => page.put(0, y, line));
      return page;
    }
    const team = (id: number) => carColor(look, id);
    const black = look.ground,
      white = look.ink;
    const muted = look.dither ? "#525854" : "#9da5ae",
      line = look.dither ? "#a7aba6" : "#384149";
    const ink = { fg: white },
      bold = { ...ink, bold: true },
      dim = { fg: muted },
      subtle = { fg: line };
    const stripe = (fg: string) => (plain ? { over: true, bold: true } : { bg: fg, fg: black, bold: true });
    const width = Math.min(stacked ? 120 : 268, columns),
      height = Math.min(stacked ? 38 : 96, rows);
    const left = Math.floor((columns - width) / 2),
      top = Math.floor((rows - height) / 2);
    const put = (x: number, y: number, s: string, style: Style = ink) => page.put(x + left, y + top, s, style) - left;
    const right = (end: number, y: number, s: string, style: Style = ink) => page.right(end + left, y + top, s, style);
    // Resizing reflows the chosen arrangement, never switches standings to the other side.
    const inset = !stacked;
    const rail = inset ? Math.min(68, Math.max(33, Math.floor(width * 0.31))) : 0;
    const main = inset ? width - rail - 3 : width;
    const boardRows = Math.min(6, Math.max(3, models.length));
    const head = height >= 38 ? 3 : 2;
    const bottom = height - 1;
    const gap = height >= 36 ? 1 : 0;
    const tape = inset ? bottom - 1 - gap : bottom - 2 - gap - boardRows;
    const trackRows = tape - head;
    const over = at >= stage.duration;
    const params = { columns: main, rows: trackRows, look, track, at, camera, selected, reduced, blocks: blocks && !plain, dots: !blocks && !plain };
    const { grid, view, screen, state, art } = stage.frame(params);
    const { scene } = state;
    /** The place to say for a row. At the flag two that are level share one, and where no one was right nobody has any. */
    const placeOf = (i: number): number | null => {
      const { right } = scene.cars[i];
      return !over ? i + 1 : right ? 1 + scene.cars.filter((c) => c.right > right).length : null;
    };
    if (art) art.paint(page, left, top + head);
    else paint(page, grid, left, top + head, plain, look);

    let x = put(0, 0, " LINES ", { fg: white, bold: true, over: true });
    x = put(x + 1, 0, "Replay", bold);
    const ruleWidth = width - x - readable.length - date.length - 5;
    put(x + 2, 0, cut(safe(run.rule), ruleWidth) + ", " + date, dim);
    right(width - 1, 0, readable, dim);
    if (head === 3) put(0, 1, "─".repeat(width), subtle);
    const y = head - 1;
    x = put(0, y, "▚▚ ", bold);
    x = put(x, y, track.place, bold);
    const mode = over ? "FINISH" : !playing ? "PAUSED" : at < 0 ? "START" : reduced ? "REDUCED" : "RACING";
    const fullCaption =
      camera === "director"
        ? "DIRECTOR / " + view.shot.toUpperCase()
        : camera === "focus"
          ? "FOLLOW / " + cut(names[selected], 16).toUpperCase()
          : camera === "chase"
            ? "CHASE / " + called(selected).toUpperCase()
            : "CIRCUIT";
    const room = main - x - mode.length - (at < 0 ? 10 : 4);
    const caption = fullCaption.length <= room ? fullCaption
      : camera === "director" ? view.shot.toUpperCase()
      : ends(fullCaption, room);
    const end = main - caption.length - 2;
    const space = end - mode.length - x;
    const lights = space >= 12 ? 2 : space >= 7 ? 1 : 0;
    if (space >= 6 + 5 * lights) put(x + 1, y, "‹ ›", dim);
    right(main - 1, y, caption, { fg: camera === "focus" || camera === "chase" ? team(selected) : white, bold: true });
    right(end, y, mode, { fg: over ? look.gold : !playing ? white : look.bar, bold: true });
    if (lights) for (let j = 0; j < 5; j++)
      put(end - mode.length - (5 - j) * lights, y, j < scene.lights ? "●" : "○", { fg: j < scene.lights ? look.lamp : muted });
    if (space >= 27) right(end - mode.length - 13, y, "↑↓ MODEL", dim);

    if ((at < 0 || !playing || plain) && camera !== "focus") {
      const used: [number, number][] = [];
      // A car's number is its place on the board. Between two readings the road may be a moment ahead of it, and then it has none.
      const road = [...state.cars].sort((a, b) => b.d - a.d).map((c) => c.id);
      for (const p of screen) {
        const rank = scene.cars.findIndex((c) => c.car === p.id) + 1;
        const name = codes[p.id],
          len = 5 + name.length;
        if (p.x < 0 || p.y < 0 || p.x > grid.w || p.y > grid.h) continue;
        const dx = p.hx / 2 + len / 2 + 1,
          dy = p.hy / 4 + 1;
        for (const [u, v] of [
          [0, -dy],
          [0, dy],
          [-dx, 0],
          [dx, 0],
          [-dx, -dy],
          [dx, dy],
        ]) {
          const tx = Math.round(p.x / 2 + u - len / 2),
            ty = Math.floor(p.y / 4 + v);
          if (tx < 0 || ty < 0 || tx + len > main || ty >= trackRows) continue;
          if (
            screen.some((q) => Math.abs(q.x / 2 - tx - len / 2) < q.hx / 2 + len / 2 && Math.abs(q.y / 4 - ty - 0.5) < q.hy / 4 + 0.52)
          )
            continue;
          if (used.some(([cx, cy]) => Math.abs(cx - tx) < 12 && cy === ty)) continue;
          used.push([tx, ty]);
          put(tx, head + ty, road[rank - 1] === p.id && placeOf(rank - 1) !== null ? " " + two(placeOf(rank - 1)!) + " " : "    ", stripe(team(p.id)));
          put(tx + 4, head + ty, " " + name, { fg: team(p.id), bold: true });
          break;
        }
      }
    }
    const change = boardChanges.findLast((m) => at >= m.time && at < m.time + 1450);
    if (!over && playing && !reduced && change && scene.cars[change.slot].car === change.id) {
      const { id, slot, other } = change;
      const stop = put(1, head, " ↑ P" + (slot + 1) + " ", stripe(team(id)));
      const room = main - stop - 2;
      const pass = slot ? ends(called(id), Math.floor((room - 8) / 2)) + " passes " + ends(called(other), Math.ceil((room - 8) / 2))
        : ends(called(id), room - 15) + " takes the lead";
      put(stop, head, " " + pass + " ", bold);
    }
    if (over) {
      const first = scene.cars[0];
      // Where nobody was right there is no winner, so nobody has first place or its color.
      const level = scene.cars.filter((c) => c.right === first.right);
      const won = level.length > 1 ? " were level, right on " + first.right + " each." : " was right on " + first.right + " of " + first.answered + ".";
      const badge = main < 65 ? " P1 " : " ▚▚  P1 ";
      const room = main - badge.length + (inset ? 1 : 0);
      const whole = level.length > 2 ? level.length + " models" : level.map((c) => names[c.car]).join(" and ");
      const split = whole.length + won.length > room && (level.length > 1 || room - won.length < 12);
      const nameRoom = (split ? room : room - won.length) - 5 * (level.length - 1);
      const who = level.length > 2 ? whole : level.map((c) => ends(names[c.car], Math.floor(nameRoom / level.length))).join(" and ");
      if (first.right) {
        put(0, head, badge, stripe(look.gold));
        put(badge.length, head, who + (split ? "" : won), bold);
        if (split) put(0, head + 1, won, bold);
      } else put(1, head, !scene.answered ? "No model answered. Every call failed." : "No model was right on any case.", bold);
      const message = first.right ? (level.length > 1 ? names[first.car] + ": " : "") + proposes(run.models[first.car]).map(safe).join(" ") : "";
      // Three lines at the most, and a mark where there was more.
      const three = (lines: string[]) => (lines.length > 3 ? [...lines.slice(0, 2), cut(lines[2] + " " + lines[3], main - 4)] : lines);
      const location = three(wrap("Kept in " + safe(kept) + ".", main - 4));
      const summary = message ? three(wrap(message, main - 4)) : [];
      const lines = [...summary, ...location];
      lines.forEach((line, i) => put(1, tape - lines.length + i, " " + line + " ", i < summary.length ? ink : dim));
    }

    // The diamonds mark actual passes in the road plan. A seek and a shot cut
    // both use this one replay clock, including the slow approach to a pass.
    const start = put(0, tape, (playing ? "Ⅱ " : "▷ ") + clock(at) + " ", bold);
    const far = main - 24;
    const mark = (t: number) => start + Math.round(((far - start) * (t + OUT_MS)) / (stage.duration + OUT_MS));
    const now = mark(at);
    put(start, tape, "━".repeat(now - start), ink);
    put(now, tape, "─".repeat(far - now + 1), subtle);
    for (const t of stage.marks.slice(0, 2)) put(mark(t), tape, "│", dim);
    for (const m of stage.moves) put(mark(m.time), tape, "◆", { fg: team(m.attacker) });
    put(now, tape, "┃", bold);
    right(main - 1, tape, clock(stage.duration) + " replay  " + String(speed).padStart(3) + "×", dim);

    const railX = width - rail;
    const rowGap = inset && height >= 31 + boardRows ? 2 : 1;
    const short = height < 34;
    const boardY = inset ? bottom - (short ? 7 : 11) - boardRows * rowGap : tape + 1;
    const titleY = boardY - (short ? 1 : 2);
    const boardX = inset ? railX : 0;
    const boardWidth = inset ? rail : Math.floor(width * 0.45);
    const edge = boardX + boardWidth - 1;
    // The last column is as wide as the most failed calls a model has at the end, so it never moves and never runs into the count beside it.
    const digits = Math.max(3, String(plan.replay.cases).length);
    const rateRoom = boardWidth - 6 - 8 - 3 - 2 * digits;
    const most = failures(mostFailed, "failed").length;
    const word = Math.max(8, most) <= rateRoom ? "failed" : "fail";
    const tail = Math.max(8, failures(mostFailed, word).length);
    const withRate = tail <= rateRoom + 3;
    const of = edge - (withRate ? tail + 1 : 0),
      correct = of - Math.max(digits + 1, boardWidth >= 42 ? 7 : 4);
    const sectorStrip = (cx: number, cy: number) => {
      scene.sectors.forEach((lit, i) => {
        const active = !lit && (i === 0 || scene.sectors[i - 1]);
        put(cx + 5 * i, cy, " S" + (i + 1) + " ", active ? stripe(look.sector) : { fg: lit ? look.bar : muted, bold: lit });
      });
    };
    if (inset) {
      for (let j = y; j <= tape; j++) put(railX - 2, j, "│", subtle);
      put(railX, y, view.map ? "TRACKSIDE" : "CIRCUIT", bold);
      sectorStrip(width - 14, y);
      const other = stage.frame({
        ...params,
        columns: rail,
        rows: titleY - head - 1,
        camera: view.map ? "chase" : "circuit",
      });
      if (other.art) other.art.paint(page, left + railX, top + head);
      else paint(page, other.grid, left + railX, top + head, plain, look);
      put(railX, titleY - 1, "─".repeat(rail), subtle);
      put(railX, titleY, "STANDINGS", bold);
      const cases = many(plan.replay.cases, "case");
      const summary = cases + " · " + many(models.length, "model");
      right(width - 1, titleY, summary.length <= rail - 10 ? summary : cases, dim);
    }
    put(boardX, boardY, "POS   MODEL", dim);
    right(correct, boardY, "RIGHT", dim);
    right(of, boardY, "OF", dim);
    if (withRate) right(edge, boardY, scene.failed ? "RATE/ERR" : "RATE", dim);
    // The model a person follows is always on the board: in the last row before the rest, where it stands lower than that.
    const followed = scene.cars.findIndex((c) => c.car === selected);
    const low = scene.cars.length > boardRows && ["focus", "chase"].includes(camera) && followed > boardRows - 2;
    const listed = low ? [...scene.cars.slice(0, boardRows - 2), scene.cars[followed], scene.cars[0]] : scene.cars.slice(0, boardRows);
    listed.forEach((car, i) => {
      const cy = boardY + (i + 1) * rowGap;
      if (i === boardRows - 1 && scene.cars.length > boardRows) {
        put(boardX, cy, "+ " + (scene.cars.length - i) + " more models", dim);
        return;
      }
      const id = car.car;
      const place = placeOf(scene.cars.indexOf(car));
      put(boardX, cy, place === null ? "--" : two(place), place === null ? dim : { fg: placeColor(look, place), bold: true });
      put(boardX + 4, cy, selected === id && ["focus", "chase"].includes(camera) ? "▶" : "▌", { fg: team(id) });
      const name = names[id];
      const space = correct - digits - (boardX + 6);
      // A long name keeps its end too, where two of one maker's differ. A code that is a number would read as a place.
      const label = name.length <= space ? name : /^\d+$/.test(codes[id]) ? ends(name, space) : cut(codes[id] + (space >= codes[id].length + 5 ? " " + name : ""), space);
      put(boardX + 6, cy, label, { fg: team(id), bold: true });
      right(correct, cy, String(car.right), bold);
      right(of, cy, String(car.answered), dim);
      if (car.failed && withRate) right(edge, cy, failures(car.failed, word), { fg: look.lamp });
      else if (withRate) right(edge, cy, car.answered ? ((100 * car.right) / car.answered).toFixed(1) + "%" : "–", bold);
    });

    const front = scene.cars[0];
    const latencies = plan.replay.lanes[front.car].rows
      .slice(0, front.back)
      .map((r) => r.ms)
      .sort((a, b) => a - b);
    const median = latencies.length ? latencies[Math.floor(latencies.length / 2)] + " ms" : "–";
    const metrics = [
      ["Answered", scene.answered + " / " + scene.calls],
      ["Failed", String(scene.failed)],
      // A cost nobody said is not nothing: none known says so, and some known is that much at the least.
      ["Spent", scene.unpriced && scene.unpriced === scene.answered ? "not known" : (scene.spentUsd * 100).toFixed(2) + "¢" + (scene.unpriced ? "+" : "")],
      ["Leader median", median],
    ];
    const sx = inset ? railX : boardWidth + 2;
    const last = inset ? width - 1 : width - Math.floor(width * 0.23) - 1;
    const sy = inset ? bottom - (short ? 5 : 7) : boardY;
    const bar = (cx: number, cy: number, n: number) => {
      const count = Math.round((n * (scene.answered + scene.failed)) / (scene.calls || 1));
      put(cx, cy, "▰".repeat(count), { fg: look.bar });
      put(cx + count, cy, "▪".repeat(n - count), subtle);
    };
    if (inset) {
      put(sx, sy - (short ? 1 : 2), "─".repeat(rail), subtle);
      bar(sx, sy + 1, rail);
    } else {
      const px = last + 3,
        available = width - px;
      put(px, sy, "SECTORS", dim);
      sectorStrip(px, sy + 1);
      bar(px, sy + 2, available);
      const count = many(plan.replay.cases, "case") + " · " + many(models.length, "model");
      put(px, sy + 3, count.length <= available ? count : many(plan.replay.cases, "case"), dim);
    }
    metrics.forEach(([k, v], i) => {
      const cy = sy + (inset ? (short ? [0, 2, 3, 4] : [0, 3, 4, 5])[i] : i);
      put(sx, cy, k, dim);
      right(last, cy, v, i === 1 ? { fg: look.lamp, bold: true } : bold);
    });
    // The bar as Codex drew it at d10af80, with B beside T. `cut` shortens it only as far as it must: 1 Next pass to Pass, 2 Full
    // motion to Motion, 3 Camera to Cam, and 4 the arrows leave it, where there is no room for them else; they still work. `widest` puts in each
    // name its longest word, so the cut holds still while B, T, M and Space change their words. `withB` false is d10af80's own bar.
    const barOf = (cut: number, widest = false, withB = true) => {
      const list: [string, string][] = [
        ["Space", widest || over ? "Replay" : playing ? "Pause" : "Play"],
        ["R", "Restart"],
        ["C", cut >= 3 || width < 90 ? "Cam" : "Camera"],
        ...(stage.moves.length ? [["P", cut >= 1 || width < 90 ? "Pass" : "Next pass"] as [string, string]] : []),
        ...(cut < 4 ? [["←→", "Track"] as [string, string]] : []),
        ["L", "Look"],
        ["M", (widest || reduced) && cut < 2 && width >= 96 ? "Full motion" : "Motion"],
        ["T", widest || !stacked ? "Stack" : "Side"],
        ...(withB ? [["B", widest || !blocks ? "Squares" : "Dots"] as [string, string]] : []),
        ["Q", "Quit"],
      ];
      if (width >= 105) list.splice(withB ? -3 : -2, 0, ["↑↓", "Model"]);
      if (width >= 175) list.splice(-1, 0, ["D", "Director"], ["±", "Speed"]);
      return list;
    };
    const spare = (list: [string, string][]) => width - list.reduce((n, [k, s]) => n + k.length + s.length + 1, 0);
    // Codex's rule: a chip has a space of highlight on either side where there is room for it and a space after.
    const padded = (list: [string, string][]) => spare(list) >= list.length * 3;
    // Bare, each name keeps a plain space at least before the next chip.
    const spaced = (list: [string, string][]) => spare(list) >= list.length - 1;
    // Where d10af80 padded, the bar stays padded, and only its words are cut; where it was bare, it stays bare.
    const wasPadded = padded(barOf(0, false, false));
    const cutting = [0, 1, 2, 3, 4].find((c) => (wasPadded ? padded : spaced)(barOf(c, true))) ?? 4;
    const controls = barOf(cutting);
    const pads = padded(controls);
    const spacing = (spare(controls) - (pads ? 2 : 0) * controls.length) / (controls.length - 1);
    let offset = 0;
    controls.forEach(([key, label], i) => {
      const name = pads ? " " + key + " " : key;
      const tx = offset + Math.round(i * spacing);
      put(tx, bottom, name, stripe(white));
      put(tx + name.length + 1, bottom, label, dim);
      offset += name.length + 1 + label.length;
    });
    return page;
  };
}
