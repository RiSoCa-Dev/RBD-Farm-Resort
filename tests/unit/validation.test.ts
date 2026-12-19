import { test } from "node:test";
import assert from "node:assert/strict";
import { bookingRequestSchema, expenseSchema, passwordSchema, pesoAmount, staffPaymentSchema } from "../../src/lib/validation.ts";

const base = {
  poolId: "3f1c2a1e-1b2c-4d5e-8f90-123456789abc",
  periodId: "4f1c2a1e-1b2c-4d5e-8f90-123456789abc",
  date: "2027-01-15",
  guests: "12",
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
  assert.equal(r.guests, 12);
});

test("booking request rejects bad input", () => {
  assert.ok(!bookingRequestSchema.safeParse({ ...base, mobile: "12345" }).success);
  assert.ok(!bookingRequestSchema.safeParse({ ...base, email: "not-an-email" }).success);
  assert.ok(!bookingRequestSchema.safeParse({ ...base, date: "2027-02-30" }).success);
  assert.ok(!bookingRequestSchema.safeParse({ ...base, guests: "0" }).success);
  assert.ok(!bookingRequestSchema.safeParse({ ...base, acceptTerms: false }).success);
  assert.ok(!bookingRequestSchema.safeParse({ ...base, poolId: "1 or 1=1" }).success);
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
  const p = staffPaymentSchema.safeParse({ bookingId: base.poolId, amount: "500", kind: "balance", method: "cash", externalReference: "", notes: "" });
  assert.ok(p.success);
  assert.ok(!staffPaymentSchema.safeParse({ bookingId: base.poolId, amount: "500", kind: "tip", method: "cash" }).success);
  const e = expenseSchema.safeParse({ title: "Chlorine", categoryId: base.poolId, amount: "1250.00", expenseDate: "2026-12-18", paymentMethod: "cash" });
  assert.ok(e.success);
  assert.ok(!expenseSchema.safeParse({ title: "x", categoryId: base.poolId, amount: "1", expenseDate: "2026-12-18", paymentMethod: "cash" }).success);
});

test("password policy", () => {
  assert.ok(passwordSchema.safeParse("Resort2026Pool").success);
  assert.ok(!passwordSchema.safeParse("short1A").success);
  assert.ok(!passwordSchema.safeParse("alllowercase123").success);
  assert.ok(!passwordSchema.safeParse("NoNumbersHere").success);
});
