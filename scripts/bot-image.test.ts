// A channel bot posts an image (POST /bot/<id>/rooms/<room>/image): only PNG, JPEG or WebP, and the declared type has
// to match the first bytes, so a renamed file of another kind is refused.
//   bun test scripts/bot-image.test.ts
import { describe, expect, test } from "bun:test";
import { imageMagic } from "../shared/channelBot";

const bytes = (...b: number[]) =>
  new Uint8Array([...b, ...new Array(16).fill(0)]);

describe("imageMagic", () => {
  test("PNG", () => {
    expect(
      imageMagic(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)),
    ).toBe("image/png");
  });
  test("JPEG", () => {
    expect(imageMagic(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
  });
  test("WebP", () => {
    const riff = [..."RIFF"].map((c) => c.charCodeAt(0));
    const webp = [..."WEBP"].map((c) => c.charCodeAt(0));
    expect(imageMagic(bytes(...riff, 0, 0, 0, 0, ...webp))).toBe("image/webp");
  });
  test("a RIFF that is not WebP (a WAV)", () => {
    const riff = [..."RIFF"].map((c) => c.charCodeAt(0));
    const wave = [..."WAVE"].map((c) => c.charCodeAt(0));
    expect(imageMagic(bytes(...riff, 0, 0, 0, 0, ...wave))).toBeNull();
  });
  test("HTML, GIF, empty and short input", () => {
    expect(
      imageMagic(new TextEncoder().encode("<html><body>x</body></html>")),
    ).toBeNull();
    expect(imageMagic(new TextEncoder().encode("GIF89a........"))).toBeNull();
    expect(imageMagic(new Uint8Array())).toBeNull();
    expect(imageMagic(new Uint8Array([0x89, 0x50]))).toBeNull();
  });
});
