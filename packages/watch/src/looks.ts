// The colors, in two looks. Each means one thing, and each is readable on its ground: test/looks.test.ts holds the contrast.

export type LookName = "paper" | "night";
export interface Look {
  readonly ground: string;
  readonly ink: string;
  readonly lamp: string;
  readonly bar: string;
  readonly sector: string;
  /** Paper shades with a dither, and never with a grey fill. */
  readonly dither: boolean;
  /** The results, by Nate's words of Dec 19: "The results need to have Gold for 1st, then a silver/gray, then shades of red for anything less than 2nd place." */
  readonly gold: string;
  readonly silver: string;
  /** From 3rd place down, and the last for every place after. */
  readonly reds: readonly string[];
  /** A car's own color, kept all race. None is near gold, silver, or a red, so a car's color never says a place. */
  readonly cars: readonly string[];
}
/**
 * Night's ground, ink and red, and Paper's ink, are Lines' own, from apps/workbench/src/looks/lines-geist.json. Paper's ground and the rest
 * are planning's drawing's, or new here, where Lines' look has no color for them.
 */
export const LOOKS: Readonly<Record<LookName, Look>> = {
  paper: {
    ground: "#E9E8E1", ink: "#090B0C", lamp: "#B3261E", bar: "#090B0C", sector: "#090B0C", dither: true,
    gold: "#7A5800", silver: "#5A6066", reds: ["#B3261E", "#9A1C16", "#801310", "#660C0A"],
    cars: ["#006D77", "#8A3FA0", "#35721A", "#1F4FB8", "#A0246B", "#2B2F77", "#5B43B5", "#C2185B", "#0B5D3B"],
  },
  night: {
    ground: "#090B0C", ink: "#EDEDED", lamp: "#F2695C", bar: "#5FC892", sector: "#C792EA", dither: false,
    gold: "#F5C542", silver: "#C3C9CF", reds: ["#FF8A7D", "#F2695C", "#E94F42", "#DF4437"],
    cars: ["#3FD0E1", "#E879F9", "#A6E22E", "#6C9CFF", "#FF9A4D", "#F9A8D4", "#A78BFA", "#C99A6B", "#2DD4A0"],
  },
};

/** A place's color on the board. */
export const placeColor = (look: Look, place: number): string => (place === 1 ? look.gold : place === 2 ? look.silver : look.reds[Math.min(place - 3, look.reds.length - 1)]!);
export const carColor = (look: Look, car: number): string => look.cars[car % look.cars.length]!;

/** How far one color stands from another, from 1 to 21, as WCAG counts it. */
export function contrast(a: string, b: string): number {
  const light = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [light(a), light(b)].sort((m, n) => n - m) as [number, number];
  return (x + 0.05) / (y + 0.05);
}
