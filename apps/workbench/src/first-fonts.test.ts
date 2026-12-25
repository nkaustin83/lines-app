// When a page's first words are drawn: with their fonts, or soon without them, and once. browser/first-fonts.spec.ts reads what a page shows.
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";

import { drawnIn, FIGURES, WORDS } from "./first-fonts.ts";

/** A page whose fonts come when told. */
const page = (t: TestContext, here: string[] = []) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const loads = new Map<string, { yes: (v: unknown) => void; no: (e: unknown) => void }>();
  const fonts = { check: (f: string) => here.some((h) => f === `1em "${h}"`), load: (f: string) => new Promise((yes, no) => void loads.set(f, { yes, no })) };
  const had = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { value: { fonts }, configurable: true });
  t.after(() => (had ? Object.defineProperty(globalThis, "document", had) : Reflect.deleteProperty(globalThis, "document")));
  let drawn = 0;
  drawnIn([WORDS, FIGURES], () => void drawn++);
  const settled = () => new Promise((r) => setImmediate(r));
  return { drawn: () => drawn, asked: () => [...loads.keys()], comes: async (f: string) => (loads.get(`1em "${f}"`)!.yes([]), await settled()), fails: async (f: string) => (loads.get(`1em "${f}"`)!.no(new Error("made up")), await settled()) };
};

test("with its fonts here, a page is drawn at once, and asks for none", (t) => {
  const p = page(t, [WORDS, FIGURES]);
  assert.deepEqual([p.drawn(), p.asked()], [1, []]);
});

test("a page waits for the last of its fonts, and is drawn once", async (t) => {
  const p = page(t, [FIGURES]);
  assert.deepEqual([p.drawn(), p.asked()], [0, [`1em "${WORDS}"`, `1em "${FIGURES}"`]]);
  await p.comes(FIGURES);
  assert.equal(p.drawn(), 0);
  await p.comes(WORDS);
  assert.equal(p.drawn(), 1);
  t.mock.timers.tick(5_000);
  assert.equal(p.drawn(), 1);
});

test("a font that fails holds nothing, and one that never comes holds the page for 400 ms from when its code was ready", async (t) => {
  const failed = page(t);
  await failed.fails(WORDS);
  assert.equal(failed.drawn(), 0, "the other may still come");
  await failed.fails(FIGURES);
  assert.equal(failed.drawn(), 1);
  t.mock.timers.reset();
  const never = page(t);
  await never.comes(WORDS);
  assert.equal(never.drawn(), 0);
  t.mock.timers.tick(400);
  assert.equal(never.drawn(), 1);
  await never.comes(FIGURES);
  assert.equal(never.drawn(), 1);
});

test("a page that asked something first, as who is signed in, has waited that long already: its fonts have only what is left of the 400 ms", async (t) => {
  const now = performance.now();
  for (const [asked, left] of [[300, 100], [1_000, 1]] as const) {
    t.mock.method(performance, "now", () => now + asked);
    const p = page(t);
    await new Promise((r) => setImmediate(r));
    assert.equal(p.drawn(), 0, "one more turn, for a font that came meanwhile");
    t.mock.timers.tick(left);
    assert.equal(p.drawn(), 1, `${asked} ms after its code`);
    t.mock.timers.reset();
    t.mock.restoreAll();
  }
});
