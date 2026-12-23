// Contrast for the rule surface's words, by the WCAG formula, from the CSS it ships and Lines' look. No import here runs,
// so plain Node tests it. Each text is read on the background it sits on: the draft frame's, the base's bg-surface
// (shell/src/draft.tsx:25), or its own. A system color is read at its light value, the harder case on a dark page: it is
// what a surface gets that is not told the page is dark. None is in the styles that ship.

export type Look = { light: Record<string, string>; dark: Record<string, string> };
export type Mode = "light" | "dark";

/** The texts a person reads on the surface, each with where its color and its background come from. */
const TEXTS: { what: string; color: string; background: string | "frame"; opacity?: string }[] = [
  { what: "the labels and the legend", color: ".rule-draft", background: "frame" },
  { what: "the words typed in a field", color: ".rule-draft input[type=text], .rule-draft textarea, .rule-draft select", background: ".rule-draft input[type=text], .rule-draft textarea, .rule-draft select" },
  { what: "a button's words", color: ".rule-draft button", background: ".rule-draft button" },
  { what: "the note under the form", color: ".rule-draft .note", background: "frame", opacity: ".rule-draft .note" },
];
const SYSTEM: Record<string, string> = { canvastext: "#000000", canvas: "#FFFFFF" };
export const MIN = 4.5;

const rules = (css: string): Map<string, Record<string, string>> => {
  const out = new Map<string, Record<string, string>>();
  for (const m of css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
    const decls: Record<string, string> = {};
    for (const d of (m[2] ?? "").split(";")) {
      const i = d.indexOf(":");
      if (i > 0) decls[d.slice(0, i).trim()] = d.slice(i + 1).trim();
    }
    out.set((m[1] ?? "").trim(), decls);
  }
  return out;
};
const camel = (name: string) => name.replace(/-(\w)/g, (_, c: string) => c.toUpperCase()).replace(/(\D)(\d)/g, "$1$2");
const resolve = (value: string, tokens: Record<string, string>): string | null => {
  const v = value.trim();
  const token = v.match(/^var\(--wx-([a-z0-9-]+)\)$/);
  if (token) return tokens[camel(token[1] ?? "").replace(/-/g, "")] ?? null;
  if (SYSTEM[v.toLowerCase()]) return SYSTEM[v.toLowerCase()] ?? null;
  return /^#[0-9a-f]{6}$/i.test(v) ? v : null;
};
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const lum = (hex: string) => {
  const [r, g, b] = rgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
};
const blend = (fg: string, bg: string, a: number) => {
  const f = rgb(fg);
  const b = rgb(bg);
  return `#${f.map((c, i) => Math.round(c * a + (b[i] ?? 0) * (1 - a)).toString(16).padStart(2, "0")).join("")}`;
};
export const ratio = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
};

/** Every text on the surface under 4.5 to 1, or that cannot be read, in either mode. None is what passes. */
export function contrastProblems(css: string, look: Look): string[] {
  const r = rules(css);
  const problems: string[] = [];
  for (const mode of ["light", "dark"] as const) {
    const tokens = look[mode];
    const frame = tokens["surface"] ?? "";
    for (const t of TEXTS) {
      const colorValue = r.get(t.color)?.["color"] ?? r.get(".rule-draft")?.["color"];
      const bgValue = t.background === "frame" ? frame : r.get(t.background)?.["background"];
      let fg = colorValue ? resolve(colorValue, tokens) : null;
      const bg = bgValue ? resolve(bgValue, tokens) ?? (bgValue === frame ? frame : null) : null;
      if (!fg || !bg) {
        problems.push(`${mode}: ${t.what}: its color or background cannot be read`);
        continue;
      }
      const opacity = t.opacity ? Number(r.get(t.opacity)?.["opacity"] ?? 1) : 1;
      if (opacity < 1) fg = blend(fg, bg, opacity);
      const got = ratio(fg, bg);
      if (got < MIN) problems.push(`${mode}: ${t.what}: ${got.toFixed(2)} to 1, under ${MIN}`);
    }
  }
  return problems;
}
