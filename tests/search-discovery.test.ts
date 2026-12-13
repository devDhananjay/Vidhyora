import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { findPublicSearchTopic } from "../lib/search/search-topics";
import { embedJewelleryPhoto, visualDistance } from "../lib/search/visual-embedding";

test("trending topics normalize approved queries without storing free-text input", () => {
  assert.deepEqual(findPublicSearchTopic("  ＥＡＲＲＩＮＧＳ  "), {
    label: "Earrings",
    q: "earrings",
  });
  assert.equal(findPublicSearchTopic("Earrings under ₹500")?.q, "Gold finish earrings under 500");
  assert.equal(findPublicSearchTopic("earrings for customer@example.test"), undefined);
});

test("photo search ranks catalogue image structure above a different image in the same colours", async () => {
  const render = (shape: string) => sharp(Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96">
      <rect width="96" height="96" fill="#fafafa"/>${shape}
    </svg>`,
  ));
  const ring = '<circle cx="48" cy="48" r="23" fill="none" stroke="#ac7828" stroke-width="9"/>';
  const bar = '<rect x="17" y="39" width="62" height="18" fill="#ac7828"/>';
  const [reference, sameItem, differentItem] = await Promise.all([
    render(ring).png().toBuffer(),
    render(ring).jpeg({ quality: 85 }).toBuffer(),
    render(bar).png().toBuffer(),
  ]);
  const [query, match, other] = await Promise.all(
    [reference, sameItem, differentItem].map(embedJewelleryPhoto),
  );
  assert.ok(visualDistance(query, match) < visualDistance(query, other));
  assert.equal(visualDistance(query, []), Infinity);
});
