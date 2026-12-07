import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { sanitizeInternalNextPath } from "../src/lib/security/redirect.ts";
import { dbStatusToApp, appStatusToDb } from "../src/lib/supabase/mappers.ts";

test("sanitizeInternalNextPath: allows valid internal paths with query and hash", () => {
  assert.equal(sanitizeInternalNextPath("/"), "/");
  assert.equal(sanitizeInternalNextPath("/account?tab=plan#billing"), "/account?tab=plan#billing");
  assert.equal(sanitizeInternalNextPath("/admin/users/abc-123"), "/admin/users/abc-123");
});

test("sanitizeInternalNextPath: blocks open redirects including control-character bypasses", () => {
  assert.equal(sanitizeInternalNextPath("//evil.com"), "/");
  assert.equal(sanitizeInternalNextPath("/\\evil.com"), "/");
  assert.equal(sanitizeInternalNextPath("/\t/evil.com"), "/");
  assert.equal(sanitizeInternalNextPath("/\r\n/evil.com"), "/");
  assert.equal(sanitizeInternalNextPath("https://evil.com/login"), "/");
  assert.equal(sanitizeInternalNextPath("javascript:alert(1)"), "/");
  assert.equal(sanitizeInternalNextPath("evil.com"), "/");
  assert.equal(sanitizeInternalNextPath(""), "/");
  assert.equal(sanitizeInternalNextPath(null), "/");
});

test("past_due maps distinctly to 支払い失敗 and round-trips to past_due", () => {
  assert.equal(dbStatusToApp("past_due"), "支払い失敗");
  assert.equal(dbStatusToApp("canceled"), "解約済");
  assert.equal(dbStatusToApp("active"), "継続中");
  assert.equal(appStatusToDb("支払い失敗"), "past_due");
  assert.equal(appStatusToDb("解約済"), "canceled");
});

test("partner page never sends invite URLs to external QR services", () => {
  const partnerSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/partner/page.tsx"),
    "utf8"
  );
  assert.equal(partnerSrc.includes("qrserver.com"), false);
  assert.equal(partnerSrc.includes("LocalQrCode"), true);
});
