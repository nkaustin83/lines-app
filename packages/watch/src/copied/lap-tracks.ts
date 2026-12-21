// The tracks a Convert's lap is driven on: sixteen real circuits, one after another. Nate's words, Dec 18, 11:53 p.m.: "I want the track
// to rotate between actual outline/maps of F1 tracks. That's a cool little easter egg (with a hover popup w name of the track when the
// flag is hovered over)." The outlines are the ones of his design page, copied by script, from the f1-circuits dataset by Tomislav
// Bacinger, MIT: public/third-party-notices.txt holds its license. Each is drawn in 320 by 200, as straight lines from point to point, so
// where a car is on one is plain arithmetic and needs no page. No word on the page is another's mark: the orchestrator's call, Dec 19.
import tracks from "./lap-tracks.json" with { type: "json" };

export type Track = { readonly name: string; readonly place: string; readonly path: string };
export const TRACKS: readonly Track[] = tracks;
export const WIDE = 320;
export const HIGH = 200;

/** The track of a lap: each in turn, and then the first again. */
export const trackOf = (turn: number): Track => TRACKS[turn % TRACKS.length]!;

export type Point = { readonly x: number; readonly y: number };
export type Line = { readonly length: number; /** Where a part of the way round is, from 0 to 1. */ at(part: number): Point };
const made = new Map<string, Line>();
/** A track's line: how long it is, and each point on the way round. Made once for each. */
export function lineOf(path: string): Line {
  const was = made.get(path);
  if (was) return was;
  const points: Point[] = [...path.matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
  points.push(points[0]!);
  const far = [0];
  for (let i = 1; i < points.length; i++) far.push(far[i - 1]! + Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y));
  const length = far.at(-1)!;
  const line: Line = {
    length,
    at(part) {
      const want = Math.min(1, Math.max(0, part)) * length;
      const i = Math.max(1, far.findIndex((f) => f >= want));
      const [a, b, from, to] = [points[i - 1]!, points[i]!, far[i - 1]!, far[i]!];
      const k = to > from ? (want - from) / (to - from) : 0;
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
    },
  };
  made.set(path, line);
  return line;
}

/** The room one sector's name takes, with the edge round its letters, in the map's own units. Its point is the middle of its foot. */
const NAME = { wide: 15, up: 10, down: 3 };
/** Where the lap's clock lies, at the map's top left, on the narrowest panel there is: a phone's. */
const CLOCK = { left: 0, right: 112, top: 0, bottom: 37 };
type Box = { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number };
export const nameBox = ({ x, y }: Point): Box => ({ left: x - NAME.wide / 2, right: x + NAME.wide / 2, top: y - NAME.up, bottom: y + NAME.down });
export const meet = (a: Box, b: Box): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
export const clockBox: Box = CLOCK;

/** How far from its sector's middle a name may go, as parts of the sector: nearest first, and never to its end. */
const ALONG = Array.from({ length: 37 }, (_, i) => (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.025);
/**
 * Where each sector's name stands: over the middle of its sector, or the nearest place along that same sector where it is apart from the
 * names before it and from the clock. Two sides of a track may run close, as Monaco's do.
 */
export function namesOn(line: Line, sectors: number): readonly (Point & { readonly part: number })[] {
  const out: (Point & { part: number })[] = [];
  for (let i = 0; i < sectors; i++) {
    const at = (along: number) => {
      const part = (i + 0.5 + along) / sectors;
      const p = line.at(part);
      // Over the line, and never cut off at the map's top, where a track runs along it.
      return { x: p.x, y: Math.max(NAME.up, p.y - 7), part };
    };
    const apart = (p: Point) => !meet(nameBox(p), CLOCK) && out.every((o) => !meet(nameBox(p), nameBox(o)));
    out.push(ALONG.map(at).find(apart) ?? at(0));
  }
  return out;
}
