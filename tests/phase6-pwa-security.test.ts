import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import manifest from "@/app/manifest";

test("PWA manifest defines standalone Vidyora metadata and icons", () => {
  const m = manifest();
  assert.equal(m.short_name, "Vidyora");
  assert.equal(m.display, "standalone");
  assert.equal(m.theme_color, "#8b2e2e");
  assert.ok(Array.isArray(m.icons) && m.icons.length >= 1);
});

test("Service worker strictly bypasses sensitive payment, account, admin, and API routes", () => {
  const swPath = path.join(process.cwd(), "public/sw.js");
  const sw = fs.readFileSync(swPath, "utf8");
  for (const sensitive of [
    "/api/",
    "/account",
    "/checkout",
    "/orders",
    "/cart",
    "/admin",
    "/seller",
    "/uploads/",
  ]) {
    assert.ok(
      sw.includes(`"${sensitive}"`),
      `Service worker must bypass sensitive route ${sensitive}`,
    );
  }
});
