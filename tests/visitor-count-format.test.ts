import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatVisitorCount } from "../lib/visitors/format-count";

describe("formatVisitorCount", () => {
  it("formats under one thousand as plain number", () => {
    assert.equal(formatVisitorCount(0), "0");
    assert.equal(formatVisitorCount(42), "42");
    assert.equal(formatVisitorCount(999), "999");
  });

  it("formats thousands like ContentVerse 82.0K", () => {
    assert.equal(formatVisitorCount(1000), "1.0K");
    assert.equal(formatVisitorCount(82000), "82.0K");
    assert.equal(formatVisitorCount(82500), "82.5K");
  });

  it("formats millions with one decimal", () => {
    assert.equal(formatVisitorCount(1_200_000), "1.2M");
  });
});
