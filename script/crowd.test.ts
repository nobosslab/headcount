// The lot that decides who joins and who pays when: bun test script/crowd.test.ts    If one place came up more often, a guess would be worth more than one in four.
import { expect, test } from "bun:test";
import { shuffle } from "../site/live.ts";
const MANY = 40_000, four = [0, 1, 2, 3];
/** How far the counts are from equal, as the chi-square test measures it. */
const far = (counts: number[]) => { const even = MANY / counts.length; return counts.reduce((s, c) => s + (c - even) ** 2 / even, 0); };

test("everybody is kept, and the list given stays as it was", () => {
  expect(shuffle(four).sort()).toEqual(four);
  expect(four).toEqual([0, 1, 2, 3]);
});
test("all 24 orders come up equally often", () => {
  const seen = new Map<string, number>();
  for (let i = 0; i < MANY; i++) { const k = shuffle(four).join(); seen.set(k, (seen.get(k) ?? 0) + 1); }
  expect(seen.size).toBe(24);
  expect(far([...seen.values()])).toBeLessThan(65); // a fair lot fails this once in 140,000 runs
});
test("the place in the first order says nothing about the place in the second", () => {
  const pairs = Array(16).fill(0);
  for (let i = 0; i < MANY; i++) { const joined = shuffle(four); pairs[joined.indexOf(0) * 4 + shuffle(joined).indexOf(0)]++; }
  expect(far(pairs)).toBeLessThan(50); // and this once in 80,000
});
