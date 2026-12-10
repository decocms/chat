// The GIF provider of the emoji picker's GIF tab: GIPHY (https://developers.giphy.com/docs/api/endpoint). This is the
// one adapter that src/gifs.ts uses (src/services.ts gives it the key from GIF_API_KEY). To change the provider,
// replace this file. Nothing else changes.
//
// - Popular GIFs: GET /v1/gifs/trending. A search: GET /v1/gifs/search with `q` and `lang`.
// - Only "pg-13" content (`rating`).
// - The grid shows `fixed_width` (200 px wide, its WebP when GIPHY has one). The message gets `downsized_medium` (at
//   most 5 MB), else `downsized`, else `original`.
// - The cursor (`pos`) is GIPHY's offset: the next page starts at offset + count. GIPHY gives no page past offset 4999.
// - GIPHY's terms ask for "Powered by GIPHY" next to the results (`attribution`, shown by GifGrid.svelte).
// - The files are on media.giphy.com, media0.giphy.com … media4.giphy.com and i.giphy.com (`ownsMedia`).
import * as z from "zod/mini";
import type { Gif, GifFile } from "../shared/schemas";
import {
  GifProviderError,
  type GifPage,
  type GifProvider,
  type GifRequest,
} from "./gifs";

const API = "https://api.giphy.com/v1/gifs";
/** GIPHY answers no page that starts after this offset. */
const MAX_OFFSET = 4999;

// GIPHY sends the sizes as text ("200").
const Size = z.union([z.string(), z.number()]);
const Rendition = z.object({
  url: z.optional(z.string()),
  width: z.optional(Size),
  height: z.optional(Size),
  webp: z.optional(z.string()),
});
const Item = z.object({
  id: z.string(),
  title: z.optional(z.string()),
  images: z.object({
    fixed_width: z.optional(Rendition),
    downsized_medium: z.optional(Rendition),
    downsized: z.optional(Rendition),
    original: z.optional(Rendition),
  }),
});
const Answer = z.object({
  data: z.array(z.unknown()),
  pagination: z.optional(
    z.object({
      total_count: z.optional(z.number()),
      count: z.optional(z.number()),
      offset: z.optional(z.number()),
    }),
  ),
});
type Rendition = z.infer<typeof Rendition>;

function file(r: Rendition | undefined, webp = false): GifFile | null {
  const url = (webp && r?.webp) || r?.url;
  const w = Number(r?.width),
    h = Number(r?.height);
  return url && w > 0 && h > 0 ? { url, w, h } : null;
}

/** One GIPHY result as a Gif; null when it has no usable preview or full file. */
export function giphyGif(raw: unknown): Gif | null {
  const item = Item.safeParse(raw);
  if (!item.success) return null;
  const { images } = item.data;
  const preview = file(images.fixed_width, true),
    full =
      file(images.downsized_medium) ??
      file(images.downsized) ??
      file(images.original);
  if (!preview || !full) return null;
  return {
    id: item.data.id,
    title: (item.data.title ?? "").trim(),
    preview,
    full,
  };
}

async function call(
  path: "trending" | "search",
  params: Record<string, string>,
  req: GifRequest,
): Promise<GifPage> {
  const offset = Math.min(Number(req.pos ?? 0) || 0, MAX_OFFSET);
  const url = new URL(`${API}/${path}`);
  for (const [key, value] of Object.entries({
    api_key: req.key,
    limit: String(req.limit),
    offset: String(offset),
    rating: "pg-13",
    ...params,
  }))
    url.searchParams.set(key, value);
  const res = await req.fetch(url.toString(), {
    headers: { accept: "application/json" },
  });
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    throw new GifProviderError(`GIPHY answered ${res.status}`);
  }
  const answer = Answer.safeParse(await res.json().catch(() => null));
  if (!answer.success) throw new GifProviderError("GIPHY: unknown answer");
  const results = answer.data.data.flatMap((raw) => giphyGif(raw) ?? []);
  const page = answer.data.pagination,
    count = page?.count ?? answer.data.data.length,
    nextOffset = (page?.offset ?? offset) + count;
  const more =
    count > 0 &&
    nextOffset <= MAX_OFFSET &&
    (page?.total_count === undefined || nextOffset < page.total_count);
  return { results, next: more ? String(nextOffset) : null };
}

export const gifProvider: GifProvider = {
  name: "giphy",
  attribution: "Powered by GIPHY",
  trending: (req) => call("trending", {}, req),
  search: (q, req) => call("search", { q, lang: req.lang }, req),
  ownsMedia: (url) =>
    url.protocol === "https:" &&
    (url.hostname === "i.giphy.com" ||
      /^media\d?\.giphy\.com$/.test(url.hostname)),
};
