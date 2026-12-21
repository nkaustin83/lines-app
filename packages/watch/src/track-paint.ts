// Distances use the stage's lap coordinates. The painted kerb, guardrail,
// timing lines and grid all stay attached to the circuit through camera cuts.
const themes = {
  harbour: [0x114452, 0x206e7c, 0x408491, 0x101e2a, 0x122635],
  park:    [0x0f453d, 0x226e5a, 0x52957e, 0x122d27, 0x19372f],
  coast:   [0x1b355e, 0x325f8a, 0x5895b5, 0x162734, 0x1c3342],
  desert:  [0x603620, 0x965738, 0xc18e58, 0x362925, 0x41302a],
  city:    [0x3a2b5a, 0x694a92, 0xa478c4, 0x1d1c31, 0x27223b],
};
const circuit: Record<string, keyof typeof themes> = {
  Monaco: "harbour", Baku: "harbour", Montreal: "harbour",
  "Las Vegas": "city", Singapore: "city", "São Paulo": "city",
  Austin: "coast", Jeddah: "coast", Suzuka: "coast",
  Sakhir: "desert", Zandvoort: "desert",
};
const night = {
  asphalt: [0x10151b, 0x131922, 0x171d26, 0x19202a, 0x1c242e, 0x1e2631],
  edge: 0x667782, seam: 0x0c1118, grid: 0x738698, flag: 0xafbbc6,
  red: [0x772d31, 0xb84342, 0xcf594e], white: [0x58626e, 0x7c8996, 0x9aa8b5],
  rail: [0x0c141f, 0x2a394a, 0x445568, 0x607386], reflector: 0xa97445,
};
const day = {
  asphalt: [0xb8b8b6, 0xbfc0be, 0xc4c6c5, 0xc8cac8, 0xcccecc, 0xd1d3d0],
  edge: 0xfffdf3, seam: 0x727978, grid: 0x777f83, flag: 0x4d545c,
  red: [0x9b3536, 0xcd5046, 0xe57861], white: [0x919899, 0xf6f3e8, 0xfffdfa],
  rail: [0x667176, 0x98a2a1, 0xb4bfbd, 0xecf0e9], reflector: 0x984321,
};

function average(a: number, b: number, c: number, d: number) {
  const rb = (a & 0xff00ff) + (b & 0xff00ff) + (c & 0xff00ff) + (d & 0xff00ff);
  const g = (a & 0xff00) + (b & 0xff00) + (c & 0xff00) + (d & 0xff00);
  return (((rb + 0x20002) >> 2) & 0xff00ff) | (((g + 0x200) >> 2) & 0xff00);
}

function pale(n: number) {
  return ((n & 0xfefefe) >> 1) + 0x777773;
}

export class TrackPaint {
  private readonly p: typeof night;
  private readonly style: keyof typeof themes;
  readonly trim: number[];
  readonly place: string;

  constructor(place: string, paper: boolean) {
    this.place = place;
    this.p = paper ? day : night;
    this.style = circuit[place] ?? "park";
    const palette = themes[this.style];
    this.trim = paper ? palette.map((c, i) => i < 2 ? c : i === 2 ? pale(c) : pale(pale(c))) : palette;
  }

  // Draw the infield on fixed world axes. Following the nearest tangent
  // here would stretch the stripes around a hairpin.
  field(x: number, y: number) {
    return this.trim[3 + (Math.floor((x * 0.84 + y * 0.54) * 0.22) & 1)];
  }

  private stripe(a: number, d: number, side: number, field: number, inside: boolean) {
    const p = this.p, trim = this.trim;
    if (d < -0.23) {
      if (d < -0.7 && d > -0.81 && a % 6 < 1.5) return p.grid;
      return p.asphalt[d > -0.5 ? 1 : 3];
    }
    if (d < -0.06) return p.edge;
    if (d < 0.09) return p.seam;
    if (d < 1.12) {
      // A bevel on each alternating ceramic tile, with a dark outer lip.
      const phase = (a + 3 + side * 0.22 * d) % 3;
      const tile = phase < 1.5 ? p.red : p.white;
      return tile[d > 0.91 || phase % 1.5 < 0.055 ? 0 : d < 0.27 ? 2 : 1];
    }
    if (d < 1.25) return p.seam;
    if (d < 2.81) {
      if (d < 1.43 || d > 2.69) return trim[1];
      if (inside) return trim[0];
      const x = Math.abs(d - 2.05);
      const arrow = (a + 2.4 + 0.92 * x) % 12;
      // Each family has a different painted pattern on the run-off.
      if (this.style === "coast") return (a + d * 1.1) % 6 < 2.4 ? trim[1] : trim[0];
      if (this.style === "city") return x < 0.13 ? (a % 9 < 6 ? trim[2] : trim[1]) : trim[0];
      if (this.style === "desert") return Math.abs(a % 4 - 2) + x * 1.6 < 0.88 ? trim[2] : trim[0];
      if (this.style === "park") return (a + 0.72 * d) % 9 < 3 && (a + 0.72 * d) % 1 < 0.48 ? trim[2] : trim[0];
      return arrow < 3.6 && arrow % 1.2 < 0.51 ? trim[2] : trim[0];
    }
    if (d < 3.04) return p.rail[0];
    if (d < 3.77) {
      const section = (a + 1) % 9;
      if (!inside && section < 0.36) return p.reflector;
      if (section % 3 < 0.12) return p.rail[0];
      if (d < 3.21) return p.rail[3];
      if (d < 3.46) return p.rail[1];
      return p.rail[d < 3.55 ? 3 : 2];
    }
    if (d < 4.04) return p.rail[0];
    return field;
  }

  sample(a: number, line: number, off: number, edge: number, field: number, inv: number, curvature: number) {
    const p = this.p;
    const distance = a + 1800;
    if (edge > 4.04 + inv) return field;
    if (edge > -0.82 - inv * 0.5 && !(edge < -0.23 && Math.abs(line) < 0.82)) {
      const side = off < 0 ? -1 : 1;
      const inside = side * curvature > 0.045;
      // Four sub-samples keep the thin rails continuous in wide shots.
      if (inv < 0.075) return this.stripe(distance, edge, side, field, inside);
      const r = inv * 0.27;
      return average(
        this.stripe(distance - r, edge - r, side, field, inside), this.stripe(distance + r, edge - r, side, field, inside),
        this.stripe(distance - r, edge + r, side, field, inside), this.stripe(distance + r, edge + r, side, field, inside),
      );
    }
    const abs = Math.abs(off);
    if (Math.abs(line) < 0.82) {
      const square = Math.floor((line + 0.82) / 0.41) + Math.floor((off + 5.5) / 0.41);
      return (square & 1) ? p.seam : p.flag;
    }
    if (line < -1.2 && line > -58) {
      const box = -line - 1.2 - (off > 0 ? 8.94 : 0);
      const u = box % 17.88, t = Math.abs(abs - 1.95);
      if (box >= 0 && ((u < 0.16 && t < 1.45) || (u < 2.35 && Math.abs(t - 1.45) < 0.085))) return p.grid;
    }
    if (Math.abs(a - 600) < 0.11 || Math.abs(a - 1200) < 0.11) return p.grid;
    // Two rubbered lines, a darker shoulder and broad pools of light.
    const tread = Math.abs(abs - 1.15);
    const wear = tread < 0.19 ? 2 : tread < 0.48 || abs > 3.95 ? 1 : 0;
    const light = Math.abs((distance + off * 0.35) % 24 - 12);
    return p.asphalt[(light < 2.5 ? 5 : light < 5.5 ? 4 : light < 9 ? 3 : 2) - wear];
  }
}
