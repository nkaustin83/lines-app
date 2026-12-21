// The day that ships with Lines, for someone with no rules and no asks yet. Every rule, application and number in it is made up, and the
// screen says so the whole time. It goes by itself: asks come as they would from three applications at work, the same ones each time.
import type { BriefShown } from "../brief/page.ts";
import type { ConnectShown } from "../connect/page.ts";
import type { SignRule } from "../sign/page.ts";
import { dayStart, type Ask, type Day, type Ended, type WallRule } from "./day.ts";
import { colorAt } from "./page.ts";

const RULES: readonly WallRule[] = [
  { id: "kind", type: "Sort", state: "signed", model: "made-up/alder-1" },
  { id: "is-bug", type: "Flag", state: "signed", model: "made-up/birch-2" },
  { id: "urgency", type: "Rate", state: "signed", model: "made-up/alder-1" },
  { id: "needs-docs", type: "Flag", state: "no line", model: null },
  { id: "team", type: "Sort", state: "signed", model: "made-up/cedar-3" },
];
const FROM = ["a coding agent", "a support desk", "a script"] as const;
/** Their signatures, and one rule whose race waits for a yes. Its numbers are made up too. */
function madeUpSigns(opened: number): SignRule[] {
  const DAY = 86_400_000;
  const raced = (daysAgo: number, model: string, right: number) => ({ at: opened - daysAgo * DAY, cases: 200, models: 3, model, right, of: 200, madeUp: true });
  return RULES.map((rule, i): SignRule => {
    const color = colorAt(RULES, rule.id);
    const about = { id: rule.id, type: rule.type, color, keeps: false, why: null } as const;
    if (rule.id === "needs-docs")
      return {
        ...about, question: "Does this issue ask for something the docs should say?", state: "waits", race: raced(0.2, "made-up/birch-2", 187), signed: null,
        lines: [{ answer: "yes", call: 0.5, file: 0.82, atCall: { right: 91, cases: 99 }, atFile: { right: 74, cases: 76 } }, { answer: "no", call: 0.5, file: null, atCall: { right: 96, cases: 101 }, atFile: null }],
      };
    const question = { kind: "Pick what this issue is.", "is-bug": "Is this issue a bug report?", urgency: "How soon does this issue need someone?", team: "Pick the team this issue belongs to." }[rule.id] ?? "";
    return { ...about, question, state: "signed", race: raced(6 + i, rule.model!, 184 - i * 5), signed: { by: "you, on this made-up day", at: opened - (5 + i) * DAY }, lines: [{ answer: rule.type === "Flag" ? "yes" : null, call: 0.6, file: 0.9, atCall: { right: 161, cases: 172 }, atFile: { right: 118, cases: 121 } }] };
  });
}

/** This morning's Brief, or the one of the last weekday before, as the real one comes Monday to Friday at eight. */
function madeUpBrief(opened: number): BriefShown {
  const day = new Date(opened);
  day.setHours(8, 0, 0, 0);
  while (day.getTime() > opened || day.getDay() === 0 || day.getDay() === 6) day.setDate(day.getDate() - 1);
  const picks = { kind: ["bug", "feature", "question"], "is-bug": ["is-bug"], urgency: ["today", "this-week", "someday"], team: ["checkout", "search"] } as const;
  const items = [412, 409, 408, 405, 401, 398, 397].flatMap((n, i) =>
    (Object.keys(picks) as (keyof typeof picks)[]).flatMap((rule, j) => {
      const roll = chance(n * 7 + j);
      // Not every rule has a card on every issue: some carried the label already.
      if (roll > 0.82) return [];
      const filed = roll >= 0.28;
      const became: NonNullable<BriefShown["items"][number]["became"]> = filed ? (roll > 0.79 ? "undone" : "filed") : roll < 0.1 ? "waits" : rule === "is-bug" && roll > 0.2 ? "no" : roll > 0.24 ? "picked" : "yes";
      return [{ subject: `made-up/shop#${n}`, rule, pick: became === "waits" && roll < 0.06 ? null : became === "no" ? "no" : rule === "is-bug" && !filed ? "yes" : picks[rule][(i + j) % picks[rule].length]!, filed, became }];
    }),
  );
  const filed = items.filter((i) => i.filed).length;
  return { at: day.toISOString(), filed, asked: items.length - filed, waits: items.filter((i) => i.became === "waits").length, sureNo: 2, items };
}

/** Between one ask and the next, in ms, over and over. */
const GAPS = [4_600, 9_100, 3_700, 14_300, 5_200, 2_900, 11_200, 7_400, 16_100, 6_900, 3_300, 10_700];
/** How many asks the day already had when the screen opens. */
const BEFORE = 260;

/** A number that looks like chance, and is the same each time. */
const chance = (n: number): number => {
  const x = Math.sin(n * 127.1 + 11.7) * 43_758.5453;
  return x - Math.floor(x);
};

function ask(n: number, at: number, seen: number): Ask {
  const rule = RULES[[0, 1, 4, 0, 2, 1, 0, 4, 2, 0, 1, 3][Math.floor(chance(n) * 12)]!]!;
  const roll = chance(n + 0.37);
  const ended: Ended = rule.state !== "signed" ? "not on" : roll < 0.72 ? "sure" : roll < 0.86 ? "likely" : roll < 0.97 ? "approval required" : "failed";
  const asked = ended !== "not on";
  return { at, seen, from: FROM[Math.floor(chance(n + 0.71) * FROM.length)]!, rule: asked ? rule.id : null, model: asked ? rule.model : null, ended, costUsd: asked ? 0.00003 + Math.round(chance(n + 0.13) * 4) / 100_000 : 0 };
}

/** The made-up day, as someone who opened the screen at `opened` has it by `now`. */
export function madeUpDay(opened: number, now: number): Day {
  const asks: Ask[] = [];
  const start = dayStart(opened);
  // What came before the screen was opened, a little slower than what comes after, and none of it yesterday.
  for (let [i, at] = [0, opened - 3_000]; i < BEFORE && at >= start; at -= GAPS[i % GAPS.length]! * (0.7 + 1.6 * chance(Math.floor(i / 9) + 900)), i++) asks.push(ask(BEFORE - i, Math.round(at), start));
  for (let [i, at] = [0, opened + 1_800]; at <= now; at += GAPS[i % GAPS.length]!, i++) asks.push(ask(BEFORE + i + 1, at, at));
  return { rules: RULES, asks: asks.sort((a, b) => a.at - b.at) };
}

/** Two applications on no machine. Nothing is looked for, and nothing is ever written. */
export const madeUpConnect = (): ConnectShown => ({
  host: "lines.example",
  shut: "made-up",
  apps: [
    { id: "agent", name: "A coding agent", state: "ready", file: "~/.coding-agent/settings.json", change: '"lines": { "type": "http", "url": "https://lines.example/eve/v1/mcp" }', besides: "Nothing else in the file changes.", tried: null, next: "coding-agent mcp login lines", takeOut: "coding-agent mcp remove lines" },
    { id: "other", name: "Another agent", state: "has it", file: "~/.another-agent/config.toml", change: "", besides: "", tried: null, next: "another-agent mcp login lines", takeOut: "another-agent mcp remove lines" },
  ],
});

/** The made-up day as a source, read as a real one is. `now` is the clock it goes by. */
export function madeUpSource(now: () => number = Date.now) {
  const opened = now();
  return async (): Promise<{ rules: Day["rules"]; signs: readonly SignRule[]; brief: BriefShown; rows: (Omit<Ask, "seen"> & { id: string })[] }> => {
    const { rules, asks } = madeUpDay(opened, now());
    return { rules, signs: madeUpSigns(opened), brief: madeUpBrief(opened), rows: asks.map(({ seen: _seen, ...row }) => ({ id: `${row.at}`, ...row })) };
  };
}
