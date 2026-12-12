import { test } from "node:test";
import assert from "node:assert/strict";
import { allowanceSoFar } from "../src/budget.ts";

const D = 86_400_000;
const dec6 = Date.UTC(2026, 11, 6);
const opts = { reserve: 6000, reserveAfter: Date.UTC(2026, 11, 10), maxDaily: 5000 };
const key = { leftMonth: 14_000, usedToday: 1000, resetAt: Date.UTC(2027, 0, 1) };

test("before the deadline it spends down to the reserve over the days left", () => {
  const { daily } = allowanceSoFar(key, opts, dec6 + D / 2);
  // 15,000 left at day start, 6,000 kept, 4 days to Dec 10
  assert.equal(daily, 2250);
});

test("spending is paced through the day", () => {
  const morning = allowanceSoFar(key, opts, dec6 + D / 4).soFar;
  const evening = allowanceSoFar(key, opts, dec6 + (3 * D) / 4).soFar;
  assert.ok(morning < evening);
  assert.ok(morning <= 2250 / 4 + 60);
});

test("after the deadline it spreads what is left to the monthly reset", () => {
  const dec20 = Date.UTC(2026, 11, 20);
  const { daily } = allowanceSoFar({ leftMonth: 5_000, usedToday: 0, resetAt: Date.UTC(2027, 0, 1) }, opts, dec20 + 1000);
  assert.equal(daily, Math.floor(5000 / 12));
});

test("a bigger plan is capped by maxDaily", () => {
  const { daily } = allowanceSoFar({ leftMonth: 440_000, usedToday: 0, resetAt: Date.UTC(2027, 0, 1) }, opts, dec6 + 1);
  assert.equal(daily, 5000);
});
