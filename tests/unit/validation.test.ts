import { test } from "node:test";
import assert from "node:assert/strict";
import { bookingRequestSchema, expenseSchema, guestLookupSchema, passwordSchema, pesoAmount, selectionSchema, staffBookingSchema, staffPaymentSchema } from "../../src/lib/validation.ts";

const base = {
  facilityId: "3f1c2a1e-1b2c-4d5e-8f90-123456789abc",
  selection: { date: "2027-01-15", period_id: "4f1c2a1e-1b2c-4d5e-8f90-123456789abc", adults: "12", children: 0 },
  fullName: "  Juan Dela Cruz ",
  mobile: "0917 123 4567",
  email: "Juan@Example.COM ",
  specialRequests: "",
  paymentMethod: "gcash",
  idempotencyKey: "5f1c2a1e-1b2c-4d5e-8f90-123456789abc",
  acceptTerms: true,
};

test("booking request is normalised", () => {
  const r = bookingRequestSchema.parse(base);
  assert.equal(r.fullName, "Juan Dela Cruz");
  assert.equal(r.mobile, "09171234567");
  assert.equal(r.email, "juan@example.com");
  assert.equal(r.selection.adults, 12);
});

test("prices sent by the browser are dropped", () => {
  const r = selectionSchema.parse({ ...base.selection, total: 1, price: 1, discount: 999 });
  assert.deepEqual(Object.keys(r).sort(), ["adults", "children", "date", "period_id"]);
});

test("staff can book without an email", () => {
  const b = { facilityId: base.facilityId, selection: base.selection, fullName: "Ana Cruz", mobile: base.mobile, email: "", source: "walk_in", paymentMethod: "cash" };
  assert.equal(staffBookingSchema.parse(b).email, null);
  assert.ok(!staffBookingSchema.safeParse({ ...b, source: "online" }).success);
});

test("guest lookup accepts a code with or without the dash", () => {
  for (const code of ["A1B2C-3D4E5", "a1b2c3d4e5", "guest@example.com"]) assert.ok(guestLookupSchema.safeParse({ reference: "rbd-2026-000001", code }).success, code);
  for (const code of ["", "12345", "ZZZZZ-ZZZZZ"]) assert.ok(!guestLookupSchema.safeParse({ reference: "RBD-2026-000001", code }).success, code);
});

test("booking request rejects bad input", () => {
  assert.ok(!bookingRequestSchema.safeParse({ ...base, mobile: "12345" }).success);
  assert.ok(!bookingRequestSchema.safeParse({ ...base, email: "not-an-email" }).success);
  assert.ok(!bookingRequestSchema.safeParse({ ...base, selection: { ...base.selection, date: "2027-02-30" } }).success);
  assert.ok(!bookingRequestSchema.safeParse({ ...base, selection: { ...base.selection, adults: "0" } }).success);
  assert.ok(!bookingRequestSchema.safeParse({ ...base, acceptTerms: false }).success);
  assert.ok(!bookingRequestSchema.safeParse({ ...base, facilityId: "1 or 1=1" }).success);
  assert.ok(!bookingRequestSchema.safeParse({ ...base, paymentMethod: "crypto" }).success);
});

test("peso amounts are exact decimal strings", () => {
  assert.equal(pesoAmount().parse("1,000.5"), "1000.50");
  assert.ok(!pesoAmount().safeParse("0").success);
  assert.equal(pesoAmount({ allowZero: true }).parse("0"), "0.00");
  assert.ok(!pesoAmount().safeParse("-100").success);
  assert.ok(!pesoAmount().safeParse("10.999").success);
});

test("staff payment and expense schemas", () => {
  const p = staffPaymentSchema.safeParse({ bookingId: base.facilityId, amount: "500", kind: "balance", method: "cash", externalReference: "", notes: "" });
  assert.ok(p.success);
  assert.ok(!staffPaymentSchema.safeParse({ bookingId: base.facilityId, amount: "500", kind: "tip", method: "cash" }).success);
  const e = expenseSchema.safeParse({ title: "Chlorine", categoryId: base.facilityId, amount: "1250.00", expenseDate: "2026-12-18", paymentMethod: "cash" });
  assert.ok(e.success);
  assert.ok(!expenseSchema.safeParse({ title: "x", categoryId: base.facilityId, amount: "1", expenseDate: "2026-12-18", paymentMethod: "cash" }).success);
});

test("password policy", () => {
  assert.ok(passwordSchema.safeParse("Resort2026Pool").success);
  assert.ok(!passwordSchema.safeParse("short1A").success);
  assert.ok(!passwordSchema.safeParse("alllowercase123").success);
  assert.ok(!passwordSchema.safeParse("NoNumbersHere").success);
});
