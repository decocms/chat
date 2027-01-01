// Posts on X that a message links to, and their cards (TweetCard.svelte). The server reads each post from X's public
// embed data (GET /api/tweets/:id); this module asks once for each id in the page.
import { client } from "../../lib/client/api";
import { TweetResult } from "../../../shared/schemas";

const STATUS =
  /https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/(?:[A-Za-z0-9_]{1,15}|i(?:\/web)?)\/status(?:es)?\/(\d{1,20})/g;
/** At most this many cards under one message. */
const MAX_TWEETS = 2;

/** The ids of the posts on X that the text links to, in order, without repeats. */
export function tweetIds(text: string, max = MAX_TWEETS): string[] {
  const ids: string[] = [];
  for (const match of text.matchAll(STATUS)) {
    const id = match[1]!;
    if (!ids.includes(id)) ids.push(id);
    if (ids.length >= max) break;
  }
  return ids;
}

type Load = (id: string) => Promise<TweetResult | null>;
const fromServer: Load = async (id) => {
  const res = await client("/").api.tweets[":id"].$get({ param: { id } });
  if (res.status === 429) throw new Error("rate limited");
  if (!res.ok) return null;
  const r = TweetResult.safeParse(await res.json());
  return r.success ? r.data : null;
};

/** The day of the post, in the reader's language; nothing for a post with no date. */
export const tweetDate = (ts: TweetResult["ts"], locale?: string) =>
  ts
    ? new Date(ts).toLocaleDateString(locale, {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "";

/** The post's pictures, without its video or GIF. */
export const tweetPhotos = (tweet: TweetResult | null) =>
  tweet?.media.filter((media) => media.kind === "photo") ?? [];

/** One request for each id. A failure that can pass (rate limit, network) is not kept, so the next view asks again. */
function createTweetLoader(load: Load = fromServer) {
  const cache = new Map<string, Promise<TweetResult | null>>();
  return (id: string) => {
    const known = cache.get(id);
    if (known) return known;
    const next = load(id).catch(() => {
      cache.delete(id);
      return null;
    });
    cache.set(id, next);
    return next;
  };
}
export const loadTweet = createTweetLoader();
