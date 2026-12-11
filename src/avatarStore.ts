// One code for every picture a person, a bot or an agent carries: what is accepted (type, size, content), how it is
// stored (R2, a version = the time it was set) and how it is served (a member's GET, revalidated by its ETag).
// Who may set which picture, and where its key is, stays with each owner (src/services.ts saveAvatar, src/hooks.ts,
// src/channelBot.ts, src/agentAdmin.ts); the shape of its URL is shared/avatar.ts.
import { AVATAR_TYPES } from "../shared/schemas";
import { fileHeaders } from "./fileHeaders";

/** Bytes a picture may have: a webhook's, a channel bot's and an agent's (a person's own picture: PERSON_AVATAR_MAX). */
export const AVATAR_MAX = 256_000;
export const PERSON_AVATAR_MAX = 1_000_000;
/** The first bytes of the image types allowed (no SVG): the declared type must match the content. */
const MAGIC: Record<string, (b: Uint8Array) => boolean> = {
  "image/png": (b) =>
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every(
      (x, i) => b[i] === x,
    ),
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/webp": (b) =>
    b[0] === 0x52 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x46 &&
    b[8] === 0x57 &&
    b[9] === 0x45 &&
    b[10] === 0x42 &&
    b[11] === 0x50,
};

/** Why a picture is refused (type, size, content), or null. */
export function avatarProblem(
  img: { type: string; body: ArrayBuffer },
  max = AVATAR_MAX,
): { error: string; status: 413 | 415 } | null {
  if (!AVATAR_TYPES.includes(img.type))
    return { error: "Use a PNG, JPEG or WebP image.", status: 415 };
  if (!img.body.byteLength || img.body.byteLength > max)
    return {
      error: `Image empty or over ${Math.round(max / 1000)} KB.`,
      status: 413,
    };
  if (
    !MAGIC[img.type]!(
      new Uint8Array(img.body, 0, Math.min(12, img.body.byteLength)),
    )
  )
    return { error: "The image does not match its type.", status: 415 };
  return null;
}
/** What a picture needs of the R2 bucket (env.FILES). */
export type PictureStore = {
  put(
    key: string,
    value: ArrayBuffer,
    options: { httpMetadata: { contentType: string } },
  ): Promise<unknown>;
  delete(key: string): Promise<unknown>;
};
/** Keep a picture (already checked) under `key`; returns its new version. */
export async function putAvatar(
  files: PictureStore,
  key: string,
  img: { type: string; body: ArrayBuffer },
): Promise<number> {
  await files.put(key, img.body, { httpMetadata: { contentType: img.type } });
  return Date.now();
}
/** A picture's answer for a member of its room. The chat's URL has no version, so it is revalidated: an ETag answers
 *  304 and the bytes cross only when the picture changed. */
export const pictureResponse = (
  req: Request,
  obj: {
    body: ReadableStream;
    httpEtag: string;
    httpMetadata?: { contentType?: string };
  },
) => {
  const headers = {
    ...fileHeaders(obj.httpMetadata?.contentType ?? "image/png", "avatar"),
    "cache-control": "private, no-cache",
    etag: obj.httpEtag,
  };
  if (req.headers.get("if-none-match") === obj.httpEtag) {
    void obj.body.cancel();
    return new Response(null, { status: 304, headers });
  }
  return new Response(obj.body, { headers });
};
