// What a line is held to, in numbers. Both the lane and a page need them, so they sit with the shapes.

/**
 * The fewest calibration cases at or above a line before it may be signed.
 * Ruled by Nate on Dec 7: 30 for a call line and 100 for a file line, counted
 * above the line, not across the rule.
 */
export const MIN_CASES = { call: 30, file: 100 } as const;

/**
 * The lower end of a 95 percent Wilson interval for a right rate. 95 right of
 * 100 gives about 0.89: the rate could really be that low. The report shows it.
 */
export function rightRateLowerBound(right: number, cases: number, z = 1.96): number {
  if (cases <= 0) return 0;
  const p = right / cases;
  const z2 = z * z;
  const centre = p + z2 / (2 * cases);
  const spread = z * Math.sqrt((p * (1 - p)) / cases + z2 / (4 * cases * cases));
  return Math.max(0, (centre - spread) / (1 + z2 / cases));
}
