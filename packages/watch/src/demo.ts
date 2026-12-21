import type { RaceRun } from "@eve-lines/race/run";

// The approved illustration asks all three models about a case as one group.
// This permutation belongs only to the bundled fictional race. Never apply
// it to a kept run or to a different version of the fixture.
const order = [
  130, 30, 126, 102, 100, 83, 135, 54, 81, 99, 75, 95, 120, 104, 51, 125, 67, 26, 13, 60, 25, 113, 55, 106, 136, 78, 64, 68, 128, 139,
  110, 9, 16, 59, 115, 3, 61, 137, 27, 45, 21, 149, 20, 14, 145, 87, 76, 123, 48, 31, 39, 7, 11, 19, 144, 93, 2, 1, 127, 97, 109, 49,
  86, 40, 105, 24, 132, 141, 56, 91, 146, 15, 124, 121, 133, 69, 85, 116, 43, 118, 42, 103, 122, 73, 98, 18, 112, 37, 66, 28, 53, 32,
  92, 4, 47, 134, 44, 129, 70, 148, 89, 88, 96, 6, 114, 79, 77, 0, 52, 58, 38, 23, 10, 117, 57, 147, 34, 138, 111, 90, 140, 29, 94, 101,
  107, 82, 143, 84, 108, 8, 74, 41, 119, 5, 80, 35, 142, 65, 131, 17, 71, 62, 63, 50, 12, 22, 33, 36, 46, 72,
];
export function illustration(run: RaceRun): RaceRun {
  if (run.from !== "made-up" || run.rule !== "made-up-kind" || run.models.length !== 3 || run.rows.length !== 450) return run;
  const groups = new Map<string, RaceRun["rows"]>();
  for (const row of run.rows) {
    const list = groups.get(row.case) ?? [];
    list.push(row);
    groups.set(row.case, list);
  }
  const rows = order.flatMap((i) => groups.get(run.rows[i].case) ?? []);
  if (groups.size !== order.length || rows.length !== run.rows.length || new Set(rows).size !== rows.length) return run;
  return { ...run, rows };
}
