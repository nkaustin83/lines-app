// Made-up races for the tests: a Sort, a Flag and a Rate, each totaled by the race's own code.
import { parseRaceRun, readRows, type RaceRun } from "@eve-lines/race/run";

const FORMS = { sort: ["bug", "idea", "question"], flag: ["yes", "no"], rate: ["p1", "p2", "p3"] } as const;
export type Form = keyof typeof FORMS;

export function made(form: Form, { cases = 40, models = ["x/one", "x/two"], failed = 2, ms = (i: number) => 80 + ((i * 37) % 90), ranAt = "2026-12-19T18:00:00.000Z" } = {}): RaceRun {
  const options = FORMS[form];
  const rows = models.flatMap((model, m) =>
    Array.from({ length: cases }, (_, i) => {
      const truth = options[i % options.length]!;
      const out = m === 1 && i % 11 === 5 && i / 11 < failed;
      const right = (i * 7 + m * 3) % 10 > m;
      const pick = out ? null : right ? truth : options[(i + 1) % options.length]!;
      return { case: `x/shop#${i + 1}`, model, truth, pick, p: out ? null : 0.5 + ((i * 13) % 50) / 100, usd: out ? null : 0.00004 + m * 0.00001, ms: ms(i + m), answeredBy: out ? null : model, error: out ? "timeout" : null };
    }),
  );
  const base = {
    kind: "lines-race-run" as const,
    version: 1 as const,
    rule: `made-up-${form}`,
    ...(form === "sort" ? {} : { form }),
    ...(form === "rate" ? { levels: [...options] } : {}),
    words: `sha256:${"0".repeat(64)}`,
    mayFile: true,
    askOnly: [],
    ranAt,
    from: "made-up" as const,
    cases: Object.fromEntries(options.map((o) => [o, rows.filter((r) => r.model === models[0] && r.truth === o).length])),
    targets: { call: 0.9, file: 0.95, callReading: "rate" as const, fileReading: "rate" as const },
    capUsd: 0.05,
    estimateUsd: 0.01,
    spentUsd: rows.reduce((n, r) => n + (r.usd ?? 0), 0),
    unbilled: 0,
    stopped: null,
    rows,
  };
  return parseRaceRun({ ...base, models: models.map((id) => readRows(base, { id, zeroDataRetention: true, ...(form === "sort" ? {} : { askedAs: "choice" }) } as Parameters<typeof readRows>[1], "made up")) });
}
