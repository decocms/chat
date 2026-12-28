/**
 * MediaRecorder writes a WebM file as it records, so the file never says how long it is: a player shows no time and
 * cannot move to a point. This writes the length into the file (the `Duration` element of its `Info`). Another format,
 * or a file that is not as MediaRecorder writes it, comes back as it was.
 */
const EBML = 0x1a45dfa3,
  SEGMENT = 0x18538067,
  INFO = 0x1549a966,
  SCALE = 0x2ad7b1,
  DURATION = 0x4489;

type Element = { id: number; start: number; body: number; size: number | null };

/** One EBML element's header at `at`: its id, where its body starts, and its size (null: unknown, until the end). */
function header(bytes: Uint8Array, at: number): Element | null {
  const first = bytes[at];
  if (!first) return null;
  const idLength = Math.clz32(first) - 23;
  if (idLength > 4) return null;
  let id = 0;
  for (let i = 0; i < idLength; i++) id = id * 256 + (bytes[at + i] ?? 0);
  const sizeAt = at + idLength,
    lead = bytes[sizeAt];
  if (!lead) return null;
  const length = Math.clz32(lead) - 23;
  if (sizeAt + length > bytes.length) return null;
  let size = lead & (0xff >> length),
    unknown = size === 0xff >> length;
  for (let i = 1; i < length; i++) {
    const byte = bytes[sizeAt + i]!;
    unknown &&= byte === 0xff;
    size = size * 256 + byte;
  }
  return {
    id,
    start: at,
    body: sizeAt + length,
    size: unknown ? null : size,
  };
}

/** `size` in 8 bytes: any size fits, so the length of the header does not depend on it. */
function size8(size: number): number[] {
  const out = [0x01];
  for (let i = 6; i >= 0; i--) out.push(Math.floor(size / 256 ** i) % 256);
  return out;
}

export function withDuration(
  bytes: Uint8Array<ArrayBuffer>,
  ms: number,
): Uint8Array<ArrayBuffer> {
  const ebml = header(bytes, 0);
  if (ebml?.id !== EBML || ebml.size === null) return bytes;
  const segment = header(bytes, ebml.body + ebml.size);
  // A Segment of a known size would need a new size too; MediaRecorder never writes one.
  if (segment?.id !== SEGMENT || segment.size !== null) return bytes;
  let at = segment.body;
  for (;;) {
    const part = header(bytes, at);
    if (!part || part.size === null) return bytes;
    if (part.id !== INFO) {
      at = part.body + part.size;
      continue;
    }
    const end = part.body + part.size;
    let scale = 1_000_000;
    for (let inner = part.body; inner < end;) {
      const field = header(bytes, inner);
      if (!field || field.size === null || field.id === DURATION) return bytes;
      if (field.id === SCALE) {
        scale = 0;
        for (let i = 0; i < field.size; i++)
          scale = scale * 256 + bytes[field.body + i]!;
      }
      inner = field.body + field.size;
    }
    if (!scale) return bytes;
    const duration = new Uint8Array(11);
    duration.set([0x44, 0x89, 0x88]);
    new DataView(duration.buffer).setFloat64(3, (ms * 1_000_000) / scale);
    const head = new Uint8Array([
      0x15,
      0x49,
      0xa9,
      0x66,
      ...size8(part.size + duration.length),
    ]);
    const out = new Uint8Array(
      bytes.length - (part.body - part.start) + head.length + duration.length,
    );
    out.set(bytes.subarray(0, part.start));
    out.set(head, part.start);
    out.set(bytes.subarray(part.body, end), part.start + head.length);
    out.set(duration, part.start + head.length + part.size);
    out.set(
      bytes.subarray(end),
      part.start + head.length + part.size + duration.length,
    );
    return out;
  }
}

/** The recording with its length in the file. */
export async function finishedAudio(blob: Blob, ms: number): Promise<Blob> {
  if (!blob.type.startsWith("audio/webm")) return blob;
  try {
    return new Blob(
      [withDuration(new Uint8Array(await blob.arrayBuffer()), ms)],
      { type: blob.type },
    );
  } catch {
    return blob;
  }
}
