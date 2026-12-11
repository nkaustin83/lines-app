import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { orderFor, orderJsonSchema, parseOrder } from "../src/index.ts";

const read = (path: string): unknown => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const order = { kind: "lines-order", version: 1, about: "Made up.", orders: [{ project: "made-up", workflow: "made-up-flow", rules: ["b", "a"] }] };

test("rules/order.json's shape is frozen, and says rule, never job", () => {
  assert.deepEqual(orderJsonSchema(), read("../frozen/order.schema.json"), "The shape changed. Run the freeze script in the same commit.");
  assert.doesNotMatch(JSON.stringify(orderJsonSchema()), /\bjobs?\b/i);
});

test("an order is read for its project and workflow, and none is an empty list", () => {
  const o = parseOrder(order);
  assert.deepEqual(orderFor(o, "made-up", "made-up-flow"), ["b", "a"]);
  assert.deepEqual(orderFor(o, "made-up", "other"), []);
});

test("the shape refuses a rule named twice, two orders for one workflow, and anything else", () => {
  assert.throws(() => parseOrder({ ...order, orders: [{ ...order.orders[0], rules: ["a", "a"] }] }), /named twice/);
  assert.throws(() => parseOrder({ ...order, orders: [order.orders[0], order.orders[0]] }), /two orders/);
  assert.throws(() => parseOrder({ ...order, extra: 1 }));
});
