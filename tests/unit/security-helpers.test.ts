import { test } from "node:test";
import assert from "node:assert/strict";
import { toCsv } from "../../src/lib/csv.ts";
import { parseDbError } from "../../src/lib/errors.ts";
import { IMAGE_TYPES, MAX_PROOF_BYTES, PROOF_TYPES, UploadError, sniffMime, validateUpload } from "../../src/lib/uploads.ts";

test("CSV neutralises spreadsheet formulas and quotes correctly", () => {
  const csv = toCsv(["Name", "Note", "Amount"], [["=HYPERLINK(\"x\")", "a,b", 1000], ["+63917", 'say "hi"', null], ["@SUM(A1)", "plain", -5]]);
  assert.ok(csv.startsWith("\uFEFF"), "has BOM for Excel");
  const lines = csv.replace(/^\uFEFF/, "").split("\r\n");
  assert.equal(lines[0], "Name,Note,Amount");
  assert.equal(lines[1], `"'=HYPERLINK(""x"")","a,b",1000`);
  assert.equal(lines[2], `'+63917,"say ""hi""",`);
  assert.equal(lines[3], `'@SUM(A1),plain,-5`);
});

test("database errors map to friendly text without leaking internals", () => {
  assert.equal(parseDbError({ message: "SLOT_TAKEN: that slot was just booked" }).code, "SLOT_TAKEN");
  const leaked = parseDbError({ message: 'duplicate key value violates unique constraint "secret_idx"' });
  assert.equal(leaked.code, "UNKNOWN");
  assert.ok(!leaked.message.includes("secret_idx"));
  assert.equal(parseDbError({ message: "new row violates row-level security policy" }).code, "PERMISSION_DENIED");
  assert.equal(parseDbError(null).code, "UNKNOWN");
});

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const pdf = new TextEncoder().encode("%PDF-1.7 test");
const html = new TextEncoder().encode("<html><script>alert(1)</script>");

test("file type is detected from content, not the name", () => {
  assert.equal(sniffMime(png), "image/png");
  assert.equal(sniffMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg");
  assert.equal(sniffMime(pdf), "application/pdf");
  assert.equal(sniffMime(html), null);
});

test("validateUpload enforces allow-list and size", async () => {
  const ok = await validateUpload(new Blob([png], { type: "text/html" }), PROOF_TYPES, MAX_PROOF_BYTES);
  assert.equal(ok.mime, "image/png");
  assert.equal(ok.extension, "png");
  assert.match(ok.sha256, /^[a-f0-9]{64}$/);
  await assert.rejects(validateUpload(new Blob([html], { type: "image/png" }), PROOF_TYPES, MAX_PROOF_BYTES), UploadError);
  await assert.rejects(validateUpload(new Blob([pdf]), IMAGE_TYPES, MAX_PROOF_BYTES), UploadError);
  await assert.rejects(validateUpload(new Blob([new Uint8Array(MAX_PROOF_BYTES + 1)]), PROOF_TYPES, MAX_PROOF_BYTES), UploadError);
  await assert.rejects(validateUpload(null, PROOF_TYPES, MAX_PROOF_BYTES), UploadError);
});
