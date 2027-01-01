// The PNG work of an evidence run: Chromium's screenshots (8-bit RGB or RGBA, not interlaced) in, a difference out.
import { deflateSync, inflateSync } from "node:zlib";

export type Pixels = { width: number; height: number; data: Uint8Array };

export function encodePng({ width, height, data }: Pixels) {
  const row = width * 4 + 1,
    raw = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++)
    raw.set(data.subarray(y * width * 4, (y + 1) * width * 4), y * row + 1);
  const chunk = (type: string, body: Buffer) => {
    const content = Buffer.concat([Buffer.from(type), body]),
      out = Buffer.alloc(content.length + 8);
    out.writeUInt32BE(body.length, 0);
    content.copy(out, 4);
    out.writeUInt32BE(Bun.hash.crc32(content), content.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", head),
      chunk("IDAT", deflateSync(raw)),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}

export function decodePng(bytes: Uint8Array): Pixels {
  const file = Buffer.from(bytes),
    width = file.readUInt32BE(16),
    height = file.readUInt32BE(20),
    channels = file[25] === 6 ? 4 : file[25] === 2 ? 3 : 0;
  if (file[24] !== 8 || !channels || file[28] !== 0)
    throw new Error("Not a PNG that Chromium writes");
  const parts: Buffer[] = [];
  for (let at = 8; at < file.length;) {
    const size = file.readUInt32BE(at);
    if (file.toString("latin1", at + 4, at + 8) === "IDAT")
      parts.push(file.subarray(at + 8, at + 8 + size));
    at += size + 12;
  }
  const raw = inflateSync(Buffer.concat(parts)),
    stride = width * channels,
    lines = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)],
      from = y * (stride + 1) + 1,
      to = y * stride;
    for (let x = 0; x < stride; x++) {
      const left = x < channels ? 0 : lines[to + x - channels]!,
        up = y ? lines[to + x - stride]! : 0,
        corner = y && x >= channels ? lines[to + x - stride - channels]! : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) {
        const sum = left + up - corner,
          a = Math.abs(sum - left),
          b = Math.abs(sum - up),
          c = Math.abs(sum - corner);
        guess = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      lines[to + x] = raw[from + x]! + guess;
    }
  }
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = lines[i * channels]!;
    data[i * 4 + 1] = lines[i * channels + 1]!;
    data[i * 4 + 2] = lines[i * channels + 2]!;
    data[i * 4 + 3] = channels === 4 ? lines[i * channels + 3]! : 255;
  }
  return { width, height, data };
}

/** Changes under this, of 255 in one channel, are not counted: nobody sees them. */
export const CHANNEL_TOLERANCE = 6;

export type PixelDifference = {
  pixels: number;
  /** Where: left, top, width, height. */
  box: [number, number, number, number];
};

/** Null when the two pictures look the same. */
export function comparePixels(
  before: Uint8Array,
  after: Uint8Array,
): PixelDifference | null {
  if (Buffer.compare(before, after) === 0) return null;
  const a = decodePng(before),
    b = decodePng(after),
    width = Math.max(a.width, b.width),
    height = Math.max(a.height, b.height);
  let pixels = 0,
    left = width,
    top = height,
    right = -1,
    bottom = -1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if (!differs(a, b, x, y)) continue;
      pixels++;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  return pixels
    ? { pixels, box: [left, top, right - left + 1, bottom - top + 1] }
    : null;
}

function differs(a: Pixels, b: Pixels, x: number, y: number) {
  if (x >= a.width || x >= b.width || y >= a.height || y >= b.height)
    return true;
  const i = (y * a.width + x) * 4,
    j = (y * b.width + x) * 4;
  for (let channel = 0; channel < 4; channel++)
    if (
      Math.abs(a.data[i + channel]! - b.data[j + channel]!) > CHANNEL_TOLERANCE
    )
      return true;
  return false;
}

/** The head's picture, pale, with each changed pixel in red. */
export function drawDifference(before: Uint8Array, after: Uint8Array) {
  const a = decodePng(before),
    b = decodePng(after),
    width = Math.max(a.width, b.width),
    height = Math.max(a.height, b.height),
    data = new Uint8Array(width * height * 4).fill(255);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      if (differs(a, b, x, y)) data.set([225, 0, 60, 255], at);
      else {
        const from = (y * b.width + x) * 4;
        for (let channel = 0; channel < 3; channel++)
          data[at + channel] = 170 + b.data[from + channel]! / 3;
      }
    }
  return encodePng({ width, height, data });
}
