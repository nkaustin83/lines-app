import {divider,rail,garage,muted,meter} from "../instruments.ts";
// The Sign screen, as cells: each rule, whether its lines wait for a yes, and for the one chosen the race behind them and what they would
// do. No yes is given here: Nate's Pick 1 of Dec 20, 2026. One key opens the page where it is given, signed in. No framework is here.
import { carColor, LOOKS, type Look, type LookName } from "../looks.ts";
import { cut, Page, tooSmall, wrap, type Style } from "../page.ts";

export interface SignLine {
  /** The side of a Flag it is for. */
  readonly answer: "yes" | "no" | null;
  readonly call: number;
  readonly file: number | null;
  /** What it was right on, at that line and above it, in the race. */
  readonly atCall: { readonly right: number; readonly cases: number };
  readonly atFile: { readonly right: number; readonly cases: number } | null;
}
export interface SignRule {
  readonly id: string;
  readonly type: "Sort" | "Flag" | "Rate";
  readonly question: string;
  /** "waits" is a race whose lines its owner has not answered: no signature came after it. */
  readonly state: "waits" | "signed" | "draft" | "no race" | "no lines";
  /** The rule's place among the rules, for its color. */
  readonly color: number;
  readonly race: { readonly at: number; readonly cases: number; readonly models: number; readonly model: string; readonly right: number; readonly of: number; readonly madeUp: boolean } | null;
  /** The lines that wait, or the ones that are signed. */
  readonly lines: readonly SignLine[];
  /** A model that keeps what it is sent is said before its line is signed. */
  readonly keeps: boolean;
  /** Why there are no lines, in the race's own words. */
  readonly why: string | null;
  readonly signed: { readonly by: string; readonly at: number } | null;
}
/** Where the yes is given. With no page to open, it says so and how else to sign. */
export type Where = { readonly kind: "page"; readonly host: string; readonly then: string } | { readonly kind: "none" } | { readonly kind: "made-up" };

export interface SignHow {
  readonly reveal?:number;
  readonly columns: number;
  readonly rows: number;
  readonly look: LookName;
  readonly chosen: number;
  readonly where: Where;
  /** The rule whose page was opened, until it is signed. */
  readonly opened: string | null;
  /** A rule that was signed while the screen was open: its stamp lands turned over. */
  readonly landed: boolean;
}

/** The ones that wait first, and then as they are listed. */
export const inTurn = (rules: readonly SignRule[]): SignRule[] => [...rules].sort((a, b) => Number(b.state === "waits") - Number(a.state === "waits"));

const day = (at: number) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(at));
const short = (model: string) => model.split("/").at(-1)!;
const count = (n: number) => n.toLocaleString("en-US");
const SAYS: Readonly<Record<SignRule["state"], string>> = { waits: "waits for you", signed: "signed", draft: "a draft", "no race": "no race yet", "no lines": "no lines" };

/** What one line does, as lines sign says it. */
export function doesWords(line: SignLine): string[] {
  const at = (n: { right: number; cases: number }) => `right ${count(n.right)} of ${count(n.cases)} there`;
  const on = line.answer === null ? "" : `On ${line.answer}: `;
  const call = `${on}${on ? "at" : "At"} ${line.call} and above it suggests${line.answer === null ? " its pick" : ` ${line.answer}`}, and you say so: ${at(line.atCall)}.`;
  if (line.file === null || line.atFile === null) return [call, line.answer === "no" ? "It never takes a no without asking you." : "It files nothing by itself."];
  return [call, `At ${line.file} and above it ${line.answer === "no" ? "does nothing, and does not ask you" : "files by itself, and you can undo it"}: ${at(line.atFile)}.`];
}

/** What a person does about a rule that waits, in their browser, or by command where no page is named. */
function toDo(rule: SignRule, { where, opened }: SignHow): { readonly words: string; readonly strong: boolean }[] {
  if (where.kind === "made-up") return [{ words: "This day is made up, so there is nothing to sign.", strong: true }, { words: "On your own Lines, o opens this rule's sign box in your browser.", strong: false }];
  if (where.kind === "none") return [{ words: "No page of yours is named in config/address.json, so there is none to open.", strong: true }, { words: `Sign it by command, in a terminal of your own: lines sign ${rule.id}`, strong: false }];
  // The host is said before the press too: the address comes from a file in a repo, and that may be somebody else's.
  if (opened !== rule.id) return [{ words: `A yes is given in your browser, signed in. Press o to open it at ${where.host}.`, strong: true }];
  return [{ words: `Opened in your browser, at ${where.host}. It waits for your yes there.`, strong: true }, { words: where.then, strong: false }];
}

export function drawSign(page: Page, rules: readonly SignRule[], how: SignHow): Page {
  const { columns, rows } = how;
  if (tooSmall(columns, rows)) return page;
  const look: Look = LOOKS[how.look];
  const ink: Style = { fg: look.ink };
  const bold: Style = { ...ink, bold: true };
  const roomy = rows >= 30;
  const top = roomy ? 2 : 1;
  const left = columns >= 100 ? Math.min(50, Math.floor(columns*.34)) : 28;
  const listed = inTurn(rules);
  page.put(1, top, "RULES", bold);
  page.right(left,top,listed.length+" total",muted(look));
  divider(page,left+1,top,rows-2,look);
  rail(page,1,top+1,left,look,carColor(look,1));
  if (listed.length === 0) {
    page.put(1, top + 2, "No rules yet.", ink);
    return page;
  }
  const chosen = Math.min(how.chosen, listed.length - 1);
  // The chosen one is always in view, however many there are.
  const most = rows - top - 5;
  const from = Math.max(0, Math.min(chosen - Math.floor(most / 2), listed.length - most));
  listed.slice(from, from + most).forEach((rule, i) => {
    const y = top + 2 + i;
    const said = SAYS[rule.state];
    const name = cut(rule.id, left - said.length - 5);
    if (from+i===chosen) {
      page.put(1,y,"▶",{fg:carColor(look,rule.color),bold:true});
    }
    if (rule.state === "signed" || rule.state === "waits") page.put(3, y, ` ${name} `, { fg: carColor(look, rule.color), bold: true, over: true });
    else page.put(4, y, name, ink);
    page.right(left, y, said, rule.state === "waits" ? { fg: look.lamp, bold: true } : rule.state==="signed"?{fg:look.bar}:muted(look));
  });

  const rule = listed[chosen]!;
  const team=carColor(look,rule.color);
  const space=rows-top-5-listed.length;
  if(rule.race && space>=10){
    const h=Math.min(space-3,Math.ceil(left*.24)+2);
    const y=rows-h-5;
    garage(page,look,1,y,left,h,team,how.reveal??1);
    page.put(1,y+h,cut(short(rule.race.model),left-12),{fg:team,bold:true});
    page.right(left,y+h,rule.race.right+" / "+rule.race.of,bold);
    meter(page,1,y+h+1,left,rule.race.right,rule.race.of,look,team);
  }
  const x = left + 3;
  const wide = columns - x - 1;
  // What to do, and where a press goes, is never pushed off by what comes before it: its room is kept, and the rest gives way.
  const stamp = { ...bold,fg:look.bar, over: how.landed || !roomy };
  const act: { words: string; style: Style }[] =
    rule.state === "waits"
      ? toDo(rule, how).flatMap(({ words, strong }) => wrap(words, wide).map((line) => ({ words: line, style: strong ? bold : ink })))
      : rule.state === "signed" && rule.signed
        ? [...(roomy ? ["┏━━━━━━━━━━━━━━┓", "┃    SIGNED    ┃", "┗━━━━━━━━━━━━━━┛"] : [" SIGNED "]).map((words) => ({ words, style: stamp })), ...wrap(`By ${rule.signed.by}, ${day(rule.signed.at)}.`, wide).map((words) => ({ words, style: ink }))]
        : [];
  const foot = rows - 2 - act.length;
  let y = top;
  const say = (words: string, style: Style = ink) =>
    wrap(words, wide).forEach((line) => {
      if (y < foot) page.put(x, y++, line, style);
      else page.right(columns - 2, foot - 1, " …", bold);
    });
  const gap = () => void (y += roomy && y < foot ? 1 : 0);
  page.put(x, y++, cut(`${rule.id.toUpperCase()}, a ${rule.type}`, wide), bold);
  rail(page,x,y++,wide,look,team);
  say(rule.question);
  gap();
  if (rule.race) {
    const { race } = rule;
    say(`${rule.state === "signed" ? "SIGNED ON THIS RACE" : "ITS LAST RACE"}${race.madeUp ? ", ON MADE-UP CASES" : ""}`,{fg:team,bold:true});
    say(`${day(race.at)}. ${count(race.cases)} cases, ${race.models} ${race.models === 1 ? "model" : "models"}.`);
    say(`${short(race.model)} was right on ${count(race.right)} of ${count(race.of)}.`);
    gap();
  }
  if (rule.lines.length) {
    say(rule.state === "signed" ? "THE LINES" : "THE LINES IT PROPOSES", {fg:team,bold:true});
    // Keep the action and its own sample size together. Fall back to wrapped
    // sentences whenever a number or the owner's instructions would be cut.
    const fits = rule.lines.every(line =>
      [line.call,line.file].every(n=>n===null||String(n).length<=11) &&
      [line.atCall,line.atFile].every(n=>!n||count(n.cases).length<=9 && count(n.right).length<=9));
    if(wide>=72 && foot-y>=5+3*rule.lines.length && fits){
      const rightEnd=x+wide-13,ofEnd=x+wide-1;
      page.put(x,y,"AT OR ABOVE",muted(look));
      page.put(x+14,y,"ACTION",muted(look));
      page.right(rightEnd,y,"RIGHT",muted(look));
      page.right(ofEnd,y++,"OF",muted(look));
      rail(page,x,y++,wide,look,team);
      const evidence=(threshold:number,action:string,score:SignLine["atCall"])=>{
        page.put(x,y,String(threshold),{fg:team,bold:true});
        page.put(x+14,y,action,ink);
        page.right(rightEnd,y,count(score.right),bold);
        page.right(ofEnd,y++,count(score.cases),muted(look));
      };
      for(const line of rule.lines){
        evidence(line.call,"Suggest "+(line.answer??"a pick")+" for your approval",line.atCall);
        if(line.file!==null && line.atFile){
          evidence(line.file,line.answer==="no"?"Do nothing and skip the question":"File automatically, with undo",line.atFile);
        }else{
          page.put(x,y,"–",muted(look));
          page.put(x+14,y++,line.answer==="no"?"A no always needs your approval":"Never file automatically",muted(look));
        }
        y++;
      }
    } else {
      for (const line of rule.lines) doesWords(line).forEach((w) => say(w));
    }
    say("Below that, it asks you.",muted(look));
    if (rule.keeps) say(`${short(rule.race?.model ?? "The model")} keeps what it is sent.`, { fg: look.lamp, bold: true });
    gap();
  }
  if (rule.state === "draft") say("It is a draft, so it has no lines to sign. Accept it first, then race it.");
  if (rule.state === "no race") say("It has not been raced, so there is nothing to sign yet.");
  if (rule.state === "no lines") say(`Its race proposes no lines, so there is nothing to sign, and it keeps asking. ${rule.why ?? ""}`.trim());
  if(act.length && y<foot-1){
    y=foot;
    rail(page,x,y-1,wide,look,rule.state==="waits"?look.lamp:look.bar);
  }
  for (const { words, style } of act) page.put(x, y++, words, style);
  return page;
}
