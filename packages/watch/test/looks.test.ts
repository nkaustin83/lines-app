import assert from "node:assert/strict";
import { test } from "node:test";

import { contrast, LOOKS, placeColor } from "../src/looks.ts";

const far = (a: string, b: string) => Math.hypot(...[1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)));

for (const [name, look] of Object.entries(LOOKS)) {
  test(`${name}: gold, then silver, then red and another red, and each can be read on its ground`, () => {
    assert.deepEqual([1, 2, 3, 4].map((p) => placeColor(look, p)), [look.gold, look.silver, look.reds[0], look.reds[1]]);
    assert.equal(placeColor(look, 40), look.reds.at(-1));
    for (const color of [look.gold, look.silver, ...look.reds, look.ink, ...look.cars]) assert.ok(contrast(color, look.ground) >= 4.5, `${color}: ${contrast(color, look.ground).toFixed(2)}`);
    for (const red of look.reds) { const [r, g, b] = [1, 3, 5].map((i) => parseInt(red.slice(i, i + 2), 16)) as [number, number, number]; assert.ok(r > g * 1.6 && r > b * 1.6, red); }
    assert.equal(new Set(look.reds).size, look.reds.length);
  });
  test(`${name}: each car has its own color, and none of them says a place`, () => {
    look.cars.forEach((car, i) => {
      for (const other of look.cars.slice(i + 1)) assert.ok(far(car, other) > 38, `${car} ${other}`);
      for (const place of [look.gold, look.silver, ...look.reds]) assert.ok(far(car, place) > 45, `${car} and ${place}`);
      // The new road is the ground itself, with its edges and its dust drawn on it.
      assert.ok(contrast(car, look.ground) >= 4.5);
    });
  });
}
