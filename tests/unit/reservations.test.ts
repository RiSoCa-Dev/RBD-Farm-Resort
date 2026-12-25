import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { EMPTY_DRAFT, fromSelection, toSelection } from "../../src/lib/draft.ts";
import { CATALOG, isCatalogTable } from "../../src/lib/catalog-schema.ts";
import { accessCodeFor, formatCode } from "../../src/lib/access-code.ts";
import { paymongo, verifyPaymongoSignature } from "../../src/server/payments/paymongo.ts";
import type { Pool } from "../../src/types/index.ts";

const id = "3f1c2a1e-1b2c-4d5e-8f90-123456789abc";
const facility = (kind: string) => ({ id, kind }) as Pool;

test("a draft becomes a selection only when it is complete", () => {
  assert.equal(toSelection(facility("public_pool"), { ...EMPTY_DRAFT, date: "2027-01-31" }), null);
  assert.deepEqual(toSelection(facility("public_pool"), { ...EMPTY_DRAFT, date: "2027-01-31", periodId: id }), { date: "2027-01-31", adults: 2, period_id: id });
  // Cottages belong to walk-in visits; a whole-pool reservation never carries them.
  assert.equal(toSelection(facility("public_pool"), { ...EMPTY_DRAFT, date: "2027-01-31", periodId: id, cottages: 2 })?.cottages, 2);
  assert.deepEqual(toSelection(facility("public_pool"), { ...EMPTY_DRAFT, way: "exclusive", date: "2027-01-31", periodId: id, cottages: 2, packageId: id, startTime: "08:00" }), { date: "2027-01-31", adults: 2, package_id: id, start_time: "08:00" });
  assert.equal(toSelection(facility("private_pool"), { ...EMPTY_DRAFT, date: "2027-01-31", packageId: id }), null);
  assert.deepEqual(toSelection(facility("room"), { ...EMPTY_DRAFT, date: "2027-01-31", nights: 2 }), { date: "2027-01-31", adults: 2, end_date: "2027-02-02" });
});

test("a stored selection opens again for editing", () => {
  const draft = { ...EMPTY_DRAFT, date: "2027-02-27", nights: 3, adults: 3 };
  assert.deepEqual(fromSelection(toSelection(facility("room"), draft)!), draft);
});

test("admin lists validate prices, dates and tables", () => {
  assert.ok(isCatalogTable("faqs") && !isCatalogTable("user_roles") && !isCatalogTable("constructor"));
  const rule = { name: "Weekend", pool_id: id, mode: "percent", amount: "-10", days_of_week: ["0", "6"], priority: "", is_active: "on" };
  const r = CATALOG.pricing_rules.schema.parse(rule);
  assert.deepEqual([r.percent, r.price, r.days_of_week, r.priority, r.is_active, r.holidays_only], [-10, 0, [0, 6], 10, true, false]);
  assert.ok(!CATALOG.pricing_rules.schema.safeParse({ ...rule, amount: "abc" }).success);
  assert.ok(!CATALOG.pricing_rules.schema.safeParse({ ...rule, mode: "fixed", amount: "100", pool_id: "" }).success);
  assert.ok(!CATALOG.pricing_rules.schema.safeParse({ ...rule, start_date: "2027-02-01", end_date: "2027-01-01" }).success);
  const pack = CATALOG.price_packages.schema.parse({ pool_id: id, name: "Half day", hours: "4.5", price: "2,500", sort_order: "", is_admin: "1" });
  assert.deepEqual([pack.duration_minutes, pack.price, "is_admin" in pack], [270, "2500.00", false]);
  assert.ok(!CATALOG.announcements.schema.safeParse({ title: "Hello", link: "javascript:alert(1)", days: [] }).success);
  assert.ok(!CATALOG.announcements.schema.safeParse({ title: "Hello", link: "//evil.test" }).success);
});

test("verification codes are stable and readable", () => {
  assert.equal(accessCodeFor("abc"), accessCodeFor("abc"));
  assert.match(formatCode(accessCodeFor("abc")), /^[0-9A-F]{5}-[0-9A-F]{5}$/);
});

test("gateway messages need a fresh, matching signature", () => {
  const body = '{"data":{}}';
  const now = 1_800_000_000_000;
  const sign = (t: number, secret = "whsk_test") => createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  const t = now / 1000;
  assert.ok(verifyPaymongoSignature(body, `t=${t},te=${sign(t)},li=`, "whsk_test", false, now));
  assert.ok(!verifyPaymongoSignature(body, `t=${t},te=${sign(t)},li=`, "whsk_test", true, now), "test event refused in live mode");
  assert.ok(!verifyPaymongoSignature(body + " ", `t=${t},te=${sign(t)},li=`, "whsk_test", false, now), "changed body");
  assert.ok(!verifyPaymongoSignature(body, `t=${t},te=${sign(t, "other")},li=`, "whsk_test", false, now), "wrong secret");
  assert.ok(!verifyPaymongoSignature(body, `t=${t - 900},te=${sign(t - 900)},li=`, "whsk_test", false, now), "old message");
  assert.ok(!verifyPaymongoSignature(body, null, "whsk_test", false, now));
  assert.ok(!verifyPaymongoSignature(body, "garbage", "whsk_test", false, now));
});

test("gateway payments are read in centavos and unpaid ones ignored", () => {
  const event = (status: string) =>
    JSON.stringify({ data: { id: "evt_1", attributes: { type: "checkout_session.payment.paid", data: { attributes: { reference_number: "RBD-2026-000001", payments: [{ id: "pay_1", attributes: { amount: 15050, currency: "PHP", status, source: { type: "paymaya" } } }] } } } } });
  assert.deepEqual(paymongo.parse(event("paid")), { eventId: "evt_1", eventType: "checkout_session.payment.paid", reference: "RBD-2026-000001", amount: "150.50", method: "maya", externalReference: "pay_1" });
  assert.equal(paymongo.parse(event("failed")), null);
  assert.equal(paymongo.parse('{"data":{"id":"evt_2","attributes":{"type":"source.chargeable"}}}'), null);
});
