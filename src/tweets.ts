// Reads one post on X for the card under a message that links to it (web/features/link-preview). The source is X's
// public embed data (the JSON that X's own embedded posts read), not an API with a key: deco.chat stores no token for
// it. Cloudflare's cache keeps each answer for an hour.
import * as z from "zod/mini";
import type { TweetMedia, TweetResult } from "../shared/schemas";

const Variant = z.object({ content_type: z.string(), bitrate: z.optional(z.nullable(z.number())), url: z.string() });
const Media = z.object({
  type: z.string(),
  media_url_https: z.string(),
  original_info: z.optional(z.object({ width: z.number(), height: z.number() })),
  video_info: z.optional(z.object({ variants: z.array(Variant) })),
});
const Url = z.object({ url: z.string(), expanded_url: z.string() });
const Raw = z.object({
  __typename: z.optional(z.string()),
  id_str: z.string(),
  text: z.string(),
  created_at: z.string(),
  display_text_range: z.optional(z.array(z.number())),
  entities: z.optional(z.object({ urls: z.optional(z.array(Url)) })),
  user: z.object({ name: z.string(), screen_name: z.string(), profile_image_url_https: z.string() }),
  mediaDetails: z.optional(z.array(Media)),
});

export const TWEET_ID = /^\d{1,20}$/;
const PHOTO_HOST = "https://pbs.twimg.com/",
  VIDEO_HOST = "https://video.twimg.com/";
/** The largest mp4 that is not heavier than 720p (about 2.5 Mbit/s), so a phone does not load 4K. */
const MAX_BITRATE = 2_600_000;

/** The token that X's embed script sends with the id. X checks only that it is there and has this shape. */
export function tweetToken(id: string): string {
  return ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, "");
}

const decode = (text: string) =>
  text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

function mp4(variants: z.infer<typeof Variant>[]): string | null {
  const files = variants
    .filter((v) => v.content_type === "video/mp4" && v.url.startsWith(VIDEO_HOST))
    .sort((a, b) => (a.bitrate ?? 0) - (b.bitrate ?? 0));
  const fit = files.filter((v) => (v.bitrate ?? 0) <= MAX_BITRATE);
  return (fit.at(-1) ?? files[0])?.url ?? null;
}

function media(item: z.infer<typeof Media>): TweetMedia | null {
  if (!item.media_url_https.startsWith(PHOTO_HOST)) return null;
  const width = item.original_info?.width ?? 16,
    height = item.original_info?.height ?? 9;
  if (item.type === "photo") return { kind: "photo", url: `${item.media_url_https}?name=medium`, width, height };
  if (item.type !== "video" && item.type !== "animated_gif") return null;
  const url = mp4(item.video_info?.variants ?? []);
  if (!url) return null;
  return { kind: item.type === "video" ? "video" : "gif", url, poster: item.media_url_https, width, height };
}

/** One post from X's embed JSON, in the shape of the card. Null when it is not a visible post (deleted, private, age
 *  gated: X answers with another `__typename`) or when the JSON has another shape. */
export function tweetFrom(raw: unknown): TweetResult | null {
  const r = Raw.safeParse(raw);
  if (!r.success || (r.data.__typename && r.data.__typename !== "Tweet")) return null;
  const t = r.data;
  // X counts the range in code points. It leaves out the t.co link of the media and the @names of a reply.
  const [from, to] = t.display_text_range ?? [0, Infinity];
  let text = Array.from(t.text).slice(from, to).join(""); // raw-text: a tweet's text, not a message
  for (const u of t.entities?.urls ?? []) text = text.split(u.url).join(u.expanded_url);
  const handle = t.user.screen_name,
    avatar = t.user.profile_image_url_https;
  return {
    id: t.id_str,
    url: `https://x.com/${handle}/status/${t.id_str}`,
    text: decode(text).trim(),
    ts: Date.parse(t.created_at) || 0,
    author: { name: t.user.name, handle, avatar: avatar.startsWith(PHOTO_HOST) ? avatar.replace("_normal.", "_bigger.") : "" },
    media: (t.mediaDetails ?? []).map(media).filter((m): m is TweetMedia => m !== null).slice(0, 4),
  };
}

/** Null when X has no visible post with this id or does not answer. */
export async function readTweet(id: string, fetcher: typeof fetch = fetch): Promise<TweetResult | null> {
  if (!TWEET_ID.test(id)) return null;
  const url = `https://cdn.syndication.twimg.com/tweet-result?id=${id}&token=${tweetToken(id)}&lang=en`;
  try {
    // X answers 400 to a request without a User-Agent, and a Worker's fetch sends none.
    const res = await fetcher(url, {
      headers: { "user-agent": "Mozilla/5.0 (compatible; deco.chat)" },
      cf: { cacheTtl: 3600, cacheEverything: true },
    } as RequestInit);
    if (!res.ok) return null;
    return tweetFrom(await res.json());
  } catch {
    return null;
  }
}
