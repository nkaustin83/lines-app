// The pit wall's screen, as cells: the rules as a timing tower, and each ask as it lands. Planning's drawing of Dec 19, screen 1. Its live
// list says how each ask ended, where the drawing showed the answer: Lines keeps no answer, so there is none to show. No framework is here.
import {divider,rail,muted,ruleInk,trace} from "../instruments.ts";
import { placeColor, carColor, LOOKS, type Look, type LookName } from "../looks.ts";
import { cut, Page, tooSmall, wrap, type Style } from "../page.ts";
import { wallAt, type Day, type Ended, type Wall, type WallRule } from "./day.ts";

/** A rule that takes a place glides there, a new ask pushes the others down, and it stays turned over a moment longer. */
export const GLIDE_MS = 450;
export const PUSH_MS = 300;
export const FRESH_MS = 600;
/** The mark beside a rule that took a place stays this long, so someone who looks over a moment later still sees it. The next read takes it away. */
export const MARK_MS = 4_000;

export interface WallHow {
  readonly columns: number;
  readonly rows: number;
  readonly look: LookName;
  readonly plain?: boolean;
  /** Less motion: nothing glides. A new ask is still turned over, since that is its news. */
  readonly still?: boolean;
  readonly madeUp: boolean;
  /** The asks are not read at all, such as on a copy with no database. Then none of their numbers is said: not known is not none. */
  readonly unread?: boolean;
  /** What to say in their place, and whether it is something gone wrong. */
  readonly help?: { readonly words: string; readonly wrong: boolean } | undefined;
  /** What is wrong, or what is read, in a few words. */
  readonly note?: string | undefined;
  readonly paused?: boolean;
  /** False where it is said once in words, and nothing comes after. */
  readonly live?: boolean;
  /** The keys that do something here, as they stand at the foot. */
  readonly keys: readonly (readonly [key: string, what: string])[];
}

const count = (n: number) => n.toLocaleString("en-US");
/** One ask costs a few thousandths of a cent, so it says three places where a race says two. */
export const small = (usd: number): string => `${usd === 0 ? "0" : (usd * 100).toFixed(usd * 100 < 1 ? 3 : 2)} cents`;
const two = (n: number) => String(n).padStart(2, "0");
const clock = (at: number, seconds: boolean) => {
  const d = new Date(at);
  return `${two(d.getHours())}:${two(d.getMinutes())}${seconds ? `:${two(d.getSeconds())}` : ""}`;
};
const ease = (part: number) => 1 - (1 - Math.min(1, Math.max(0, part))) ** 3;
const short = (model: string) => model.split("/").at(-1)!;

const ENDED: Readonly<Record<Ended, string>> = {
  sure: "sure",
  likely: "likely",
  "approval required": "approval required",
  "not on": "no such rule is on",
  failed: "failed",
  stopped: "asked too often",
};

/** Whether the screen will look any different a moment later, with no new ask. */
export const wallMoves = (wall: Wall, still: boolean): boolean => wall.since !== null && wall.since < (still ? FRESH_MS : Math.max(GLIDE_MS, FRESH_MS));
export const wallNext = (wall: Wall): number | null => (wall.since !== null && wall.since < MARK_MS && wall.tower.some((r) => r.place < r.was) ? MARK_MS - wall.since : null);

/** The top line and the foot, the same on every screen: what it is, what it must say of itself, the time, and the keys. */
export function chrome(page: Page, title: string, now: number, { columns, rows, look: name, madeUp, note, paused, keys }: Pick<WallHow, "columns" | "rows" | "look" | "madeUp" | "note" | "paused" | "keys">): void {
  const look = LOOKS[name];
  const ink: Style = { fg: look.ink };
  const bold: Style = { ...ink, bold: true };
  const over: Style = { ...bold, over: true };
  const screen=["Pit wall","Sign","The Brief","Connect"].indexOf(title);
  const accent=carColor(look,[0,1,2,3][screen]??0);
  let x = page.put(0,0," LINES ",over);
  x=page.put(x+1,0,"▚▚",{fg:accent});
  x=page.put(x+1,0,title,bold)+2;
  if(rows>=30){
   rail(page,0,1,columns,look,accent);
   for(let i=0;i<4;i++)page.put(columns-21+i*5,1," 0"+(i+1)+" ",i===screen?{fg:accent,bold:true,over:true}:muted(look));
  }
  const said = madeUp ? "A made-up day. No model is called." : note;
  if (said) page.put(x, 0, cut(said, columns - x - 8), muted(look));
  page.right(columns - 2, 0, clock(now, false), bold);
  // While it is paused any key only wakes it, so no other key is named.
  if (paused) {
    page.put(1, rows - 1, " Paused. Press any key. ", over);
    return;
  }
  let k = 1;
  for (const [key, what] of keys) k = page.put(page.put(k, rows - 1, ` ${key} `, over) + (what ? 1 : 0), rows - 1, what, muted(look)) + 2;
}

export function drawWall(day: Day, now: number, how: WallHow): Page {
  const { columns, rows, still = false } = how;
  const page = new Page(columns, rows);
  const no = tooSmall(columns, rows);
  if (no) {
    wrap(no, Math.max(1, columns)).forEach((line, i) => page.put(0, i, line));
    return page;
  }
  const look = LOOKS[how.look];
  const ink: Style = { fg: look.ink };
  const bold: Style = { fg: look.ink, bold: true };
  // What is not read orders nothing, though it was read a moment ago.
  const wall = wallAt(how.unread ? { rules: day.rules, asks: [] } : day, now);
  const roomy = rows >= 30;
  const wide = columns >= 100;

  chrome(page, "Pit wall", now, how);
  const foot = rows - 1;

  const left = wide ? Math.max(48,Math.floor(columns*.455)) : 40;
  const top = roomy ? 2 : 1;
  divider(page,left+1,top,foot-1,look);
  tower(page, day, wall, { x: 1, y: top, columns: left, rows: roomy ? 13 : 10 }, look, { wide, still, unread: how.unread ?? false });
  const under = top + (roomy ? 14 : 10);
  if (!how.unread) minutes(page, wall, { x: 1, y: under, columns: left, rows: roomy ? 6 : 4 }, look);
  const sums = under + (roomy ? 8 : 6);
  if (!how.unread) {
    page.put(1, sums, "SPENT ON ASKS", muted(look));
    const summary=`${wall.unsaid ? "at least " : ""}${small(wall.spentUsd)}, ${count(wall.asked)} ${wall.asked === 1 ? "ask" : "asks"}`;
    if(summary.length+18>left){page.put(1,sums," ".repeat(left),ink);page.put(1,sums,summary,bold);}
    else page.put(19,sums,summary,bold);
    // So the tower's numbers and this one add up to each other.
    if (wall.unruled) page.put(wide?19:1,sums+1,`${count(wall.unruled)} named no rule that is on`,muted(look));
    page.put(1, sums + (roomy ? 3 : 2), "LEFT TO A PERSON", muted(look));
    page.put(19, sums + (roomy ? 3 : 2), count(wall.leftToAPerson), wall.leftToAPerson ? { fg: look.lamp, bold: true } : bold);
  }

  if(rows>=34&&!how.unread){
    rail(page,1,sums+5,left,look,look.bar);
    page.put(1,sums+6,"SIGNED",muted(look));
    page.right(left,sums+6,day.rules.filter(r=>r.state==="signed").length+" / "+day.rules.length+" rules",bold);
  }
  feed(page, wall, { x: left + 3, y: top, columns: columns - left - 4, rows: foot - top - 1 }, look, { still, quiet: how.paused === true || how.live === false, unread: how.unread ?? false, help: how.help, color: (id) => colorOf(day, look, id) });
  return page;
}

interface Room {
  readonly x: number;
  readonly y: number;
  readonly columns: number;
  readonly rows: number;
}

const DOING: Readonly<Record<WallRule["state"], string>> = { signed: "signed", "no line": "no line", off: "off", draft: "a draft" };

/** Where a rule stands among them all by its name, or -1. A folder and the web list the same rules in another order, and its color must not change with that. */
export const colorAt = (rules: readonly { readonly id: string }[], id: string | null): number => rules.map((r) => r.id).sort().indexOf(id ?? "");
/** A rule's own color, by its name's place among the names and never by its place on the tower, so it keeps it all day. Only a signed rule has one: it can answer. */
const colorOf = (day: Day, look: Look, id: string | null): string | null => (day.rules.some((rule) => rule.id === id && rule.state === "signed") ? carColor(look, colorAt(day.rules, id)) : null);

/** The rules, most asked first. The one in front is turned over, as the drawing has it. Its place has the race's own colors for one. A card or a rule in the red of a lamp is what is left to a person. */
function tower(page: Page, day: Day, wall: Wall, room: Room, look: Look, { wide, still, unread }: { readonly wide: boolean; readonly still: boolean; readonly unread: boolean }): void {
  const ink: Style = { fg: look.ink };
  const [x, end] = [room.x, room.x + room.columns - 1];
  // The columns, from the right: what it may do, its asks, and where there is room its model.
  const stateAt = end - 6;
  const asksEnd = stateAt - 2;
  const modelAt = wide ? x + 22+Math.floor((room.columns-48)*.45) : asksEnd - 4;
  const typeAt = modelAt - 6;
  page.put(x, room.y, "RULES", { ...ink, bold: true });
  if (!unread) page.put(x + 7, room.y, "by asks today",muted(look));
  const head = room.y + 1;
  page.put(x, head, " P  RULE", muted(look));
  page.put(typeAt, head, "TYPE", muted(look));
  if (wide) page.put(modelAt, head, "MODEL", muted(look));
  page.right(asksEnd, head, "ASKS", muted(look));
  page.put(stateAt, head, "STATE", muted(look));
  rail(page,x,head+1,room.columns,look,carColor(look,0));
  const first = head + 2;
  const space = room.rows - 3;
  if (wall.tower.length === 0) {
    page.put(x, first, "No rules yet. Write one: lines new <rule>.", ink);
    return;
  }
  const gap = wall.tower.length * 2 <= space ? 2 : 1;
  const most = Math.floor(space / gap);
  const listed = wall.tower.length > most ? most - 1 : most;
  const part = still || wall.since === null ? 1 : ease(wall.since / GLIDE_MS);
  // A rule on its way up is drawn last, so it passes over the one it takes the place of.
  for (const row of [...wall.tower].sort((a, b) => b.place - b.was - (a.place - a.was) || b.place - a.place)) {
    if (Math.max(row.place, row.was) >= listed && row.place >= listed) continue;
    const y = first + Math.round((row.was + (row.place - row.was) * part) * gap);
    if (y >= first + listed * gap) continue;
    const signed = row.rule.state === "signed";
    const said: Style = { ...ink, bold: signed };
    page.put(x, y, " ".repeat(room.columns), ink);
    page.put(x,y,String(row.place+1).padStart(2),{...said,fg:unread?look.ink:placeColor(look,row.place+1),bold:true});
    const took = row.place < row.was && wall.since !== null && wall.since < MARK_MS;
    if (took) page.put(x + 2, y, "▲", { ...ink, bold: true });
    const color = colorOf(day, look, row.rule.id);
    const name = cut(row.rule.id, typeAt - x - 6);
    if (color === null) page.put(x + 4, y, name, said);
    else page.put(x + 3, y, ` ${name} `, { fg: color, bold: true, over: true });
    page.put(typeAt,y,row.rule.type,muted(look));
    if (wide) page.put(modelAt, y, row.rule.model === null ? "" : cut(short(row.rule.model), asksEnd - 4 - modelAt), ink);
    const fresh = row.fresh && wall.since !== null && wall.since < FRESH_MS;
    page.right(asksEnd, y, unread ? "?" : fresh ? ` ${count(row.asks)} ` : count(row.asks), { ...said, over: fresh });
    page.put(stateAt,y,row.rule.waits?"waits":DOING[row.rule.state],row.rule.waits?{fg:look.lamp,bold:true}:signed?{fg:look.bar}:muted(look));
  }
  if (listed < wall.tower.length) page.put(x + 3, first + listed * gap, `and ${wall.tower.length - listed} more`, ink);
}


/** Asks in each of the last thirty minutes, each in its own bin. The highest count is shown alongside. */
function minutes(page: Page, { minutes }: Wall, room: Room, look: Look): void {
  const ink: Style = { fg: look.ink };
  page.put(room.x, room.y, "ASKS A MINUTE", { ...ink, bold: true });
  page.put(room.x + 15, room.y, "the last half hour", ink);
  const most = Math.max(0, ...minutes);
  if (most === 0) {
    page.put(room.x, room.y + 2, "None in the last half hour.", ink);
    return;
  }
  const high = room.rows - 1;
  const base = room.y + high;
  const label = String(most);
  const width=room.columns-6;
  trace(page,look,room.x,room.y+1,width,high,minutes);
  rail(page,room.x,base+1,width,look,carColor(look,0));
  page.right(room.x+room.columns-1,room.y+1,label,{...ink,bold:true});
  page.right(room.x+room.columns-1,base,"now",muted(look));
}

/** Each ask, newest first: when, which application and how it ended, and under that the rule, the model and the cost. */
function feed(page: Page, wall: Wall, room: Room, look: Look, { still, quiet, unread, help, color }: { readonly still: boolean; readonly quiet: boolean; readonly unread: boolean; readonly help: WallHow["help"]; readonly color: (id: string | null) => string | null }): void {
  const ink: Style = { fg: look.ink };
  const { x, columns } = room;
  page.put(x, room.y, quiet || unread ? "ASKS" : "ASKS, LIVE", { ...ink, bold: true });
  const lines = room.rows>=29?3:2;
  const seconds = columns >= 46;
  const endedAt = x + columns - 18;
  const fromAt = x + (seconds ? 10 : 7);
  page.put(x, room.y + 1, "TIME", muted(look));
  page.put(fromAt, room.y + 1, "FROM, RULE", muted(look));
  page.put(endedAt, room.y + 1, "ENDED, COST", muted(look));
  rail(page,x,room.y+2,columns,look,look.bar);
  if(!quiet&&!unread)page.right(x+columns-1,room.y,"●",{fg:look.bar});
  const first = room.y + 3;
  const last = room.y + room.rows;
  // What is not read is not shown, though it was a moment ago: the connection may have ended since.
  if (unread || wall.feed.length === 0) {
    wrap(unread ? help?.words ?? "Not read. Your asks are kept in your own database: set DATABASE_URL to its address, and open this again. Or see a made-up day: lines wall --made-up" : "No application has asked today. Each ask shows here as it comes.", columns).forEach((line, i) => page.put(x, first + i, line, unread && help?.wrong ? { fg: look.lamp, bold: true } : ink));
    return;
  }
  const { since } = wall;
  // The new ones push the rest down, from under the line.
  const came = wall.feed.filter((a) => a.fresh).length;
  const part = still || since === null ? 1 : ease(since / PUSH_MS);
  const shift = Math.round((1 - part) * Math.min(came, 3) * lines);
  for (const [i, ask] of wall.feed.entries()) {
    const y = first + i * lines - shift;
    if (y > last) break;
    if (y < first) continue;
    const fresh = ask.fresh && since !== null && since < FRESH_MS;
    const person = ask.ended === "approval required";
    const said: Style = fresh ? { fg: look.ink, over: true } : ink;
    const ended: Style = fresh ? { ...said, bold: true } : { fg: person || ask.ended==="failed" ? look.lamp : ask.ended==="sure"?look.bar:look.ink, bold: person || ask.ended === "sure" };
    if (fresh) page.put(x, y, " ".repeat(columns), said);
    page.put(x,y,clock(ask.at,seconds),fresh?said:muted(look));
    page.put(fromAt, y, cut(ask.from, endedAt - fromAt - 1), { ...said, bold: true });
    page.put(endedAt, y, ENDED[ask.ended], ended);
    if (y + 1 > last) break;
    // With no rule it named none that is on, and the line above says so.
    if (ask.rule !== null) {
      const own = color(ask.rule);
      const wideAs = endedAt - fromAt - 1;
      const name = cut(ask.rule, wideAs - 2);
      const end = own === null ? page.put(fromAt, y + 1, name, ink) : page.put(fromAt, y + 1, ` ${name} `, { fg: own, bold: true, over: true });
      // Its model too, where that fits whole.
      if (ask.model !== null && end + 1 + short(ask.model).length < endedAt) page.put(end + 1, y + 1, short(ask.model), ink);
    }
    page.put(endedAt, y + 1, ask.costUsd === null ? "cost not said" : ask.model === null ? "no model called" : small(ask.costUsd), muted(look));
  }
}
