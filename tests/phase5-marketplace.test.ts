import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";

test("Phase 5 expansion migration is strictly additive and non-destructive", () => {
  const sqlPath = path.join(
    process.cwd(),
    "prisma/migrations/20261213_vidyora_platform_expansion/migration.sql",
  );
  const sql = fs.readFileSync(sqlPath, "utf8");
  assert.ok(!/\bDROP\s+TABLE\b/i.test(sql), "Migration must never DROP TABLE");
  assert.ok(!/\bTRUNCATE\b/i.test(sql), "Migration must never TRUNCATE");
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS "BridalProfile"'));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS "Reel"'));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS "CustomizationSpec"'));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS "AuditLog"'));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS "FeatureFlag"'));
});
