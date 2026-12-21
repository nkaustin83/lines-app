import {meter,rail,muted,ruleInk} from "../instruments.ts";
// The Brief's screen, as cells: the last Brief as a printed page, what Lines filed by itself and what it asked a person. It only reads. A yes
// on a card is a press in Slack today, so the screen says that and names no key for it. No framework is here.
import { carColor, LOOKS, type LookName } from "../looks.ts";
import { cut, Page, tooSmall, wrap, type Style } from "../page.ts";

/** The last Brief, as the web shows it. packages/lane's lastBrief makes one from what is kept. */
export interface BriefShown {
  readonly at: string | null;
  readonly filed: number;
  readonly asked: number;
  /** How many still wait for a person, and for each card what became of it. A hosted Lines does not say, and then no card is said to wait. */
  readonly waits?: number;
  readonly sureNo: number;
  readonly items: readonly { readonly subject: string; readonly rule: string; readonly pick: string | null; readonly filed: boolean; readonly became?: "filed" | "waits" | "yes" | "no" | "picked" | "undone" }[];
}
export interface BriefHow {
  readonly columns: number;
  readonly rows: number;
  readonly look: LookName;
  /** How many of its cards are above the top of the screen. */
  readonly from: number;
  /** How much of the page is printed, from 0 to 1: it comes from the top down, as paper does. */
  readonly printed: number;
  /** Where each rule stands among the rules, for its color, or null for one that is no rule now. */
  readonly color: (rule: string) => number | null;
  readonly unread: boolean;
  /** There is no color. */
  readonly plain?: boolean | undefined;
  /** What to say where it is not read. */
  readonly help?: string | undefined;
}

/** How long the page takes to print. */
export const PRINT_MS = 700;
const HEAD = 7;
/** How many cards fit at once. */
export const briefFits = (rows: number): number => Math.max(1, rows - HEAD - (rows >= 30 ? 2 : 1) - 3);
/** A card in as few words as it takes. Only one that waits is in red. */
const BECAME = { filed: "filed", waits: "waits for you", yes: "you said yes", no: "you said no", picked: "you picked it", undone: "undone" } as const;
const count = (n: number) => n.toLocaleString("en-US");
const cards = (n: number) => `${count(n)} ${n === 1 ? "card" : "cards"}`;

export function drawBrief(page: Page, brief: BriefShown | null, how: BriefHow): Page {
  const { columns, rows } = how;
  if (tooSmall(columns, rows)) return page;
  const look = LOOKS[how.look];
  const ink: Style = { fg: look.ink };
  const bold: Style = { ...ink, bold: true };
  const wide = columns - 4;
  const top = rows >= 30 ? 2 : 1;
  if (how.unread || brief === null || brief.at === null) {
    const words = how.unread ? how.help ?? "Not read. Your Briefs are kept in your own database: set DATABASE_URL to its address, and open this again. Or see a made-up day: lines wall --made-up" : brief === null ? "Reading the last Brief." : "No Brief has been posted yet. It comes in the morning, in Slack, once there is a new issue.";
    wrap(words, Math.min(72, wide)).forEach((line, i) => page.put(2, top + 1 + i, line, ink));
    return page;
  }
  const accent=carColor(look,2);
  page.put(2,top," THE BRIEF ",{fg:accent,bold:true,over:true});
  rail(page,2,top+2,wide,look,accent);
  const at = new Date(brief.at);
  page.put(2, top + 1, `${new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(at)} `, { ...bold, bg: look.ground });
  const total=brief.filed+brief.asked;
  const w=Math.min(Math.floor(columns*.46),58);
  const sx=columns-w-2;
  page.put(sx,top,count(brief.filed)+" FILED",{fg:look.bar,bold:true});
  page.right(columns-3,top,count(brief.asked)+" ASKED",{fg:carColor(look,1),bold:true});
  meter(page,sx,top+1,w,brief.filed,total,look,look.bar);
  const filled=Math.round(w*brief.filed/(total||1));
  // With no color the two parts are told apart by their shape.
  if(brief.asked)page.put(sx+filled,top+1,(how.plain?"▱":"▰").repeat(w-filled),{fg:carColor(look,1)});
  const sum = `${cards(brief.filed + brief.asked)}. ${count(brief.filed)} filed by your signed lines, ${count(brief.asked)} asked you.${brief.sureNo ? ` ${count(brief.sureNo)} sure ${brief.sureNo === 1 ? "no" : "noes"} besides.` : ""}`;
  page.put(2, top + 3, cut(sum, wide), bold);
  if (brief.waits !== undefined) page.put(2, top + 4, brief.waits ? `${count(brief.waits)} still ${brief.waits === 1 ? "waits" : "wait"} for you.` : "None waits for you.", brief.waits ? { fg: look.lamp, bold: true } : ink);
  const askedAt = columns - 16;
  const ruleAt = Math.min(34, Math.floor(columns * 0.36));
  const pickAt = ruleAt + Math.max(16, Math.floor((askedAt - ruleAt) * 0.5));
  page.put(2, top + 5, "ISSUE", muted(look));
  page.put(ruleAt, top + 5, "RULE", muted(look));
  page.put(pickAt, top + 5, "PICK", muted(look));
  page.put(askedAt, top + 5, "NOW", muted(look));
  rail(page,2,top+6,wide,look,accent);
  const fits = briefFits(rows);
  const from = Math.max(0, Math.min(how.from, brief.items.length - fits));
  brief.items.slice(from, from + fits).forEach((item, i, shown) => {
    const y = top + HEAD + i;
    // An issue is named once, over all its cards, and again at the top of the screen.
    if (i === 0 || shown[i - 1]!.subject !== item.subject) page.put(2, y, cut(item.subject, ruleAt - 3), bold);
    const color = how.color(item.rule);
    const name = cut(item.rule, pickAt - ruleAt - 3);
    if (color === null) page.put(ruleAt + 1, y, name, ink);
    else page.put(ruleAt, y, ` ${name} `, { fg: carColor(look, color), bold: true, over: true });
    page.put(pickAt, y, cut(item.pick ?? "no suggestion", askedAt - pickAt - 1), item.pick === null ? muted(look) : bold);
    page.put(askedAt, y, item.became ? BECAME[item.became] : item.filed ? "filed" : "asked you", item.became === "waits" ? { fg: look.lamp, bold: true } : item.filed ? {fg:look.bar} : ink);
  });
  const below = brief.items.length - from - fits;
  // The counts are of every card, and the list is of the first thirty.
  const unlisted = brief.filed + brief.asked - brief.items.length;
  const more = [from > 0 ? `${count(from)} above` : "", below > 0 ? `${count(below)} below` : "", unlisted > 0 ? `${count(unlisted)} more in Slack` : ""].filter(Boolean).join(", ");
  if(brief.items.length>fits){const y=top+HEAD; const track=columns-2;for(let j=0;j<fits;j++)page.put(track,y+j,"│",ruleInk(look)); const mark=Math.round((fits-1)*from/(brief.items.length-fits));page.put(track,y+mark,"┃",{fg:accent});}
  if (more) page.right(columns - 3, rows - 3, more, ink);
  page.put(2, rows - 2, cut("Each card is in Slack, in the Brief's channel. A yes or a no is given there.", wide), ink);
  if (how.printed < 1) {
    // What is not printed yet is bare, under the line that prints it.
    const edge = top + Math.floor(how.printed * (rows - 1 - top));
    for (let y = edge; y < rows - 1; y++) page.put(0, y, " ".repeat(columns), ink);
    page.put(1,edge,"⠿⠿ ⠿⠿ ".repeat(Math.floor((columns-2)/6)),{fg:accent});
  }
  return page;
}
