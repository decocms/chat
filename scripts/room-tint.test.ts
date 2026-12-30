import { expect, test } from "bun:test";
import { nearestTint, nearestTintOfColors } from "../shared/roomTint";

// A flat picture of one color, 4 bytes a pixel.
const flat = (r: number, g: number, b: number, a = 255) =>
  new Uint8ClampedArray(Array.from({ length: 16 }, () => [r, g, b, a]).flat());

test("a saturated color picks the room color with the nearest hue", () => {
  expect(nearestTint(flat(0x16, 0xa3, 0x4a))).toBe("green");
  expect(nearestTint(flat(0x3b, 0x82, 0xf6))).toBe("blue");
  expect(nearestTint(flat(0xf9, 0x73, 0x16))).toBe("orange");
  expect(nearestTint(flat(0xec, 0x48, 0x99))).toBe("pink");
  expect(nearestTint(flat(0xfa, 0xcc, 0x15))).toBe("yellow");
  expect(nearestTint(flat(0x8b, 0x5c, 0xf6))).toBe("purple");
});

test("grey and transparent pixels say nothing", () => {
  expect(nearestTint(flat(128, 128, 128))).toBeNull();
  expect(nearestTint(flat(0x16, 0xa3, 0x4a, 0))).toBeNull();
});

test("chroma weighs more than area: a little strong green beats a lot of pale pink", () => {
  const colors = nearestTintOfColors([
    { hex: "#22c55e", weight: 2 },
    { hex: "#f5e9ee", weight: 6 },
  ]);
  expect(colors).toBe("green");
});
