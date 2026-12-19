import { test } from "node:test";
import assert from "node:assert/strict";
import { centavosToDecimal, parseCentavos, sumCentavos, toCentavos } from "../../src/lib/money.ts";

test("parseCentavos accepts common peso formats", () => {
  assert.equal(parseCentavos("1000"), 100000);
  assert.equal(parseCentavos("1,000.50"), 100050);
  assert.equal(parseCentavos("₱ 4,500"), 450000);
  assert.equal(parseCentavos("0.1"), 10);
  assert.equal(parseCentavos(9000), 900000);
});

test("parseCentavos rejects invalid or unsafe input", () => {
  for (const bad of ["", "abc", "-5", "1.234", "1e3", "12.3.4", null, undefined, "10000000000"]) {
    assert.equal(parseCentavos(bad as string), null, `expected null for ${String(bad)}`);
  }
});

test("centavosToDecimal formats exactly", () => {
  assert.equal(centavosToDecimal(100050), "1000.50");
  assert.equal(centavosToDecimal(5), "0.05");
  assert.equal(centavosToDecimal(-250), "-2.50");
});

test("sums avoid floating point drift", () => {
  // 0.1 + 0.2 !== 0.3 in floats; in centavos it is exact.
  assert.equal(sumCentavos(["0.10", "0.20"]), 30);
  assert.equal(centavosToDecimal(sumCentavos([4500, "1000.25", "0.75"])), "5501.00");
  assert.equal(toCentavos(1234.5), 123450);
  assert.equal(toCentavos("1234.56"), 123456);
});
