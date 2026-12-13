import sharp from "sharp";

export const VISUAL_EMBEDDING_VERSION = 1;
const SIZE = 16;
const COLOUR_BINS = 8;

function normalize(values: number[], weight: number) {
  const norm = Math.hypot(...values) || 1;
  return values.map((value) => (value / norm) * weight);
}

/** Compact image descriptor for tone, edge directions and spatial contrast. */
export async function embedJewelleryPhoto(image: Buffer): Promise<number[]> {
  const pixels = await sharp(image, { limitInputPixels: 24_000_000 })
    .rotate()
    .flatten({ background: "#ffffff" })
    .resize(SIZE, SIZE, { fit: "cover", position: "attention" })
    .blur(0.45)
    .toColourspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer();
  const light: number[] = [];
  const colour = Array<number>(COLOUR_BINS ** 3).fill(0);
  for (let i = 0; i < pixels.length; i += 3) {
    const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
    light.push(0.2126 * r + 0.7152 * g + 0.0722 * b);
    const tone = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
    const saturation = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
    colour[tone] += 0.15 + saturation;
  }

  const edges = Array<number>(4 * 4 * 8).fill(0);
  for (let y = 1; y < SIZE - 1; y++) {
    for (let x = 1; x < SIZE - 1; x++) {
      const i = y * SIZE + x;
      const dx = light[i + 1] - light[i - 1];
      const dy = light[i + SIZE] - light[i - SIZE];
      const angle = (Math.atan2(dy, dx) + Math.PI) % Math.PI;
      const direction = Math.min(7, Math.floor(angle * 8 / Math.PI));
      const cell = Math.floor(y / 4) * 4 + Math.floor(x / 4);
      edges[cell * 8 + direction] += Math.hypot(dx, dy);
    }
  }

  const mean = light.reduce((sum, value) => sum + value, 0) / light.length;
  return [
    ...normalize(colour.map(Math.sqrt), Math.sqrt(0.35)),
    ...normalize(edges, Math.sqrt(0.45)),
    ...normalize(light.map((value) => value - mean), Math.sqrt(0.2)),
  ];
}

export function visualDistance(query: number[], candidate: number[]) {
  if (query.length !== candidate.length) return Infinity;
  return query.reduce((sum, value, index) => sum + (value - candidate[index]) ** 2, 0);
}
