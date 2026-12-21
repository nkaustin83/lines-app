import {divider,rail,loom,muted} from "../instruments.ts";
// The Connect screen, as cells: the applications on this machine, the file and the very change that lets one ask, where it points, and what is
// left to do after. It writes nothing itself: the command hands in what does, on a second press. No framework is here.
import {carColor, LOOKS, type LookName } from "../looks.ts";
import { cut,Page, tooSmall, wrap, type Style } from "../page.ts";

export interface ConnectApp {
  readonly id: string;
  readonly name: string;
  /** "ready" has no entry yet. "has it" has one, and it is never touched. "not looked for" is all that is known where the screen is shut. */
  readonly state: "ready" | "has it" | "not here" | "not readable" | "not looked for";
  readonly file: string;
  readonly change: string;
  readonly besides: string;
  /** What is not known to work, said before the press. */
  readonly tried: string | null;
  /** One line each, to copy: how it signs in after, and how the entry is taken out again. */
  readonly next: string;
  readonly takeOut: string;
}
export interface ConnectShown {
  readonly apps: readonly ConnectApp[];
  /** The Lines the entry points at, or null where config/address.json names none. */
  readonly host: string | null;
  /** Why nothing can be written here: a made-up day, or a person's own settings, which this is not ready for. */
  readonly shut: "made-up" | "not ready" | null;
}
/** What the screen was told after a press. */
export type Wrote = { readonly app: string; readonly copy: string | null } | { readonly app: string; readonly why: string };
export interface ConnectHow {
  readonly reveal?:number;
  readonly columns: number;
  readonly rows: number;
  readonly look: LookName;
  readonly chosen: number;
  /** The first press is made, and the second writes: "now", or "soon", while the first may still be held down. */
  readonly sure: false | "soon" | "now";
  readonly wrote: Wrote | null;
}

export const canWrite = (shown: ConnectShown, chosen: number): boolean => shown.shut === null && shown.host !== null && shown.apps[chosen]?.state === "ready";
const SAYS: Readonly<Record<ConnectApp["state"], string>> = { ready: "found", "has it": "has the entry", "not here": "not found", "not readable": "not readable", "not looked for": "not looked for" };
const BY_HAND = "Settings, Integrations, on the web";

export function drawConnect(page: Page, shown: ConnectShown, how: ConnectHow): Page {
  const { columns, rows } = how;
  if (tooSmall(columns, rows)) return page;
  const look = LOOKS[how.look];
  const ink: Style = { fg: look.ink };
  const bold: Style = { ...ink, bold: true };
  const roomy = rows >= 30;
  const top = roomy ? 2 : 1;
  const left=columns>=100? Math.min(50, Math.floor(columns*.34)):28;
  const team=carColor(look,3);
  page.put(1, top, "APPLICATIONS HERE", bold);
  page.right(left,top,String(shown.apps.length),muted(look));
  rail(page,1,top+1,left,look,team);
  divider(page,left+1,top,rows-2,look);
  shown.apps.forEach((app, i) => {
    if(i===how.chosen)page.put(1,top+2+i,"▶",{fg:team,bold:true});
    page.put(3, top + 2 + i, cut(app.name,left-3-SAYS[app.state].length), i===how.chosen?{fg:team,bold:true,over:true}:app.state==="not here"?muted(look):bold);
    page.right(left, top + 2 + i, SAYS[app.state], app.state==="has it"?{fg:look.bar}:muted(look));
  });
  const space=rows-top-shown.apps.length-6;
  if(space>=8){
    const height=Math.min(12,space-2);
    const base=top+shown.apps.length+3+Math.floor((space-height)/2);
    loom(page,look,1,base,left,height,how.reveal??1);
    page.put(1,base+height,"APP",muted(look));
    page.right(left,base+height,"LINES",bold);
  }
  const x = left + 3;
  const wide = columns - x - 1;
  let y = top;
  const app = shown.apps[how.chosen];
  if (!app) return page;
  const wrote = how.wrote?.app === app.id ? how.wrote : null;
  // What a press does, or what is left to do, keeps its room. The rest gives way.
  const act: { words: string; style: Style }[] = [];
  const add = (words: string, style: Style = ink) => wrap(words, wide).forEach((line) => act.push({ words: line, style }));
  if (shown.apps.every((a) => a.state === "not here")) add(`Neither is on this machine. Connect any other application by hand: ${BY_HAND}.`, bold);
  else if (wrote && "why" in wrote) add(wrote.why, { fg: look.lamp, bold: true });
  else if (wrote || app.state === "has it") {
    if (wrote) add(`${app.name} has the entry now.${wrote.copy ? ` The file as it was: ${wrote.copy}` : ""}`, bold);
    else add(`${app.name} has an entry named lines already, and it is never touched here.`, bold);
    if (roomy) add(" ");
    add("To sign it in, run this in a terminal, and press Allow in your browser:");
    add(app.next, bold);
    if (roomy) add(" ");
    add("To take it out again:");
    add(app.takeOut, bold);
  } else if (app.state === "not here") add(`${app.name} was not found on this machine.`, bold);
  else if (app.state === "not readable") add(`Its file is written in a way this does not read, so it is left alone. Connect it by hand: ${BY_HAND}.`, bold);
  else if (shown.shut === "made-up") add("This day is made up, so nothing is written, anywhere.", bold);
  else if (shown.shut === "not ready") add(`This is not ready for your own settings yet. Connect it on the web: ${BY_HAND}.`, bold);
  else if (shown.host === null) add("config/address.json names no page of yours, so there is no Lines to connect to.", bold);
  else if (how.sure === "soon") add(`Let go of w, and read what is added. In a moment a second press writes it, so ${app.name} can ask the rules at ${shown.host}.`, { fg: look.lamp, bold: true });
  else if (how.sure) add(`Press w again to write it, so ${app.name} can ask the rules at ${shown.host}. Any other key leaves it.`, { fg: look.lamp, bold: true });
  else add(`Press w to add it. It points at ${shown.host}.`, bold);

  const foot = rows - 2 - act.length;
  const say = (words: string, style: Style = ink) =>
    wrap(words, wide).forEach((line) => {
      if (y < foot) page.put(x, y++, line, style);
      else page.right(columns - 2, foot - 1, " …", bold);
    });
  const gap = () => void (y += roomy && y < foot ? 1 : 0);
  say(`CONNECT ${app.name.toUpperCase()}`, bold);
  rail(page,x,y++,wide,look,team);
  if ((app.state === "ready" || app.state === "not looked for") && !wrote) {
    say(`So it can ask your signed rules${shown.host ? ` at ${shown.host}` : ""}. It can ask, and nothing else. No key is in it: it signs in after, in your browser.`);
    gap();
    say("IN THIS FILE",{fg:team,bold:true});
    say(app.file,muted(look));
    gap();
    say(app.state === "ready" ? "THIS IS ADDED" : "THIS WOULD BE ADDED",{fg:team,bold:true});
    app.change.split("\n").forEach((line) => say(line,{fg:carColor(look,0)}));
    gap();
    say(app.besides);
    if (app.tried) say(app.tried);
    gap();
  }
  if(act.length && y<foot-1){
   y=foot;
   rail(page,x,y-1,wide,look,how.sure?look.lamp:team);
  }
  for (const { words, style } of act) page.put(x, y++, words, style);
  return page;
}
