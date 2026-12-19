import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, addMonths, dayOfWeek, endOfMonth, isIsoDate, monthGrid, resolveRange, resortToday, startOfMonth } from "../../src/lib/dates.ts";

test("resortToday uses Manila time (UTC+8)", () => {
  // 2026-12-19 17:30 UTC is already 2026-12-20 01:30 in Manila.
  assert.equal(resortToday(new Date("2026-12-19T17:30:00Z")), "2026-12-20");
  assert.equal(resortToday(new Date("2026-12-19T15:59:00Z")), "2026-12-19");
});

test("calendar arithmetic crosses months, years and leap days", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(addMonths("2026-12-15", 1), "2027-01-01");
  assert.equal(startOfMonth("2026-12-19"), "2026-12-01");
  assert.equal(endOfMonth("2028-02-10"), "2028-02-29");
  assert.equal(dayOfWeek("2026-12-19"), 6);
});

test("isIsoDate validates real dates only", () => {
  assert.ok(isIsoDate("2026-02-28"));
  assert.ok(!isIsoDate("2026-02-30"));
  assert.ok(!isIsoDate("2026-2-3"));
  assert.ok(!isIsoDate("2026-12-19'; drop table"));
  assert.ok(!isIsoDate(20261219));
});

test("monthGrid returns 6 Sunday-first weeks", () => {
  const grid = monthGrid("2026-12-19");
  assert.equal(grid.length, 42);
  assert.equal(dayOfWeek(grid[0].date), 0);
  assert.equal(grid.filter((d) => d.inMonth).length, 31);
});

test("resolveRange presets", () => {
  const today = "2026-12-19";
  assert.deepEqual(resolveRange("today", undefined, undefined, today), { preset: "today", from: today, to: today });
  assert.deepEqual(resolveRange("last_month", undefined, undefined, today), { preset: "last_month", from: "2026-11-01", to: "2026-11-30" });
  assert.deepEqual(resolveRange("custom", "2026-01-05", "2026-01-10", today), { preset: "custom", from: "2026-01-05", to: "2026-01-10" });
  // Invalid custom range falls back to this month.
  assert.equal(resolveRange("custom", "2026-02-10", "2026-01-01", today).preset, "month");
});
