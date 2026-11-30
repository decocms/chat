import { expect, test } from "bun:test";
import { readTweet, tweetFrom, tweetToken } from "../src/tweets";
import {
  createTweetLoader,
  tweetIds,
} from "../web/features/link-preview/tweets";
import { TweetResult } from "../shared/schemas";

// The shape of X's embed JSON (cdn.syndication.twimg.com/tweet-result), cut to the fields that the card reads.
const raw = (extra: Record<string, unknown> = {}) => ({
  __typename: "Tweet",
  id_str: "1234567890123456789",
  text: "Rocket &amp; ship https://t.co/link1 https://t.co/media1",
  created_at: "2026-07-25T19:43:41.000Z",
  display_text_range: [0, 36],
  entities: {
    urls: [
      { url: "https://t.co/link1", expanded_url: "https://example.com/launch" },
    ],
  },
  user: {
    name: "Example",
    screen_name: "example",
    profile_image_url_https:
      "https://pbs.twimg.com/profile_images/1/a_normal.jpg",
  },
  mediaDetails: [
    {
      type: "video",
      media_url_https: "https://pbs.twimg.com/amplify_video_thumb/1/img/a.jpg",
      original_info: { width: 3840, height: 2160 },
      video_info: {
        variants: [
          {
            content_type: "application/x-mpegURL",
            url: "https://video.twimg.com/a/pl/a.m3u8",
          },
          {
            content_type: "video/mp4",
            bitrate: 256000,
            url: "https://video.twimg.com/a/480.mp4",
          },
          {
            content_type: "video/mp4",
            bitrate: 2176000,
            url: "https://video.twimg.com/a/720.mp4",
          },
          {
            content_type: "video/mp4",
            bitrate: 25128000,
            url: "https://video.twimg.com/a/2160.mp4",
          },
        ],
      },
    },
  ],
  ...extra,
});

test("a post on X becomes a card: text without the media link, the 720p mp4, a bigger avatar (Viktor #7119)", () => {
  const t = tweetFrom(raw());
  expect(TweetResult.safeParse(t).success).toBe(true);
  expect(t).toEqual({
    id: "1234567890123456789",
    url: "https://x.com/example/status/1234567890123456789",
    text: "Rocket & ship https://example.com/launch",
    ts: Date.parse("2026-07-25T19:43:41.000Z"),
    author: {
      name: "Example",
      handle: "example",
      avatar: "https://pbs.twimg.com/profile_images/1/a_bigger.jpg",
    },
    media: [
      {
        kind: "video",
        url: "https://video.twimg.com/a/720.mp4",
        poster: "https://pbs.twimg.com/amplify_video_thumb/1/img/a.jpg",
        width: 3840,
        height: 2160,
      },
    ],
  });
});

test("photos and GIFs; media off X's hosts and posts that are not visible are left out", () => {
  const t = tweetFrom(
    raw({
      mediaDetails: [
        {
          type: "photo",
          media_url_https: "https://pbs.twimg.com/media/p.jpg",
          original_info: { width: 4, height: 3 },
        },
        { type: "photo", media_url_https: "https://evil.example/p.jpg" },
        {
          type: "animated_gif",
          media_url_https: "https://pbs.twimg.com/tweet_video_thumb/g.jpg",
          video_info: {
            variants: [
              {
                content_type: "video/mp4",
                bitrate: 0,
                url: "https://video.twimg.com/g.mp4",
              },
            ],
          },
        },
        {
          type: "video",
          media_url_https: "https://pbs.twimg.com/v.jpg",
          video_info: {
            variants: [
              { content_type: "video/mp4", url: "https://evil.example/v.mp4" },
            ],
          },
        },
      ],
    }),
  );
  expect(t?.media.map((m) => [m.kind, m.url])).toEqual([
    ["photo", "https://pbs.twimg.com/media/p.jpg?name=medium"],
    ["gif", "https://video.twimg.com/g.mp4"],
  ]);
  expect(tweetFrom({ __typename: "TweetTombstone" })).toBeNull();
  expect(tweetFrom({ __typename: "Tweet", id_str: "1" })).toBeNull();
  expect(tweetFrom(null)).toBeNull();
});

test("the server asks X's embed data with the token of X's embed script, and gives null on a failure", async () => {
  expect(tweetToken("20")).toMatch(/^[0-9a-z]+$/);
  const urls: string[] = [];
  const ok = await readTweet("1234567890123456789", (async (
    url: string,
    init: RequestInit,
  ) => {
    urls.push(url);
    expect(new Headers(init.headers).get("user-agent")).toContain("deco.chat");
    return Response.json(raw());
  }) as unknown as typeof fetch);
  expect(ok?.id).toBe("1234567890123456789");
  expect(urls[0]).toBe(
    `https://cdn.syndication.twimg.com/tweet-result?id=1234567890123456789&token=${tweetToken("1234567890123456789")}&lang=en`,
  );
  const fail = (async () =>
    new Response("", { status: 404 })) as unknown as typeof fetch;
  expect(await readTweet("1", fail)).toBeNull();
  const thrown = (async () => {
    throw new Error("offline");
  }) as unknown as typeof fetch;
  expect(await readTweet("1", thrown)).toBeNull();
  expect(await readTweet("../x", fail)).toBeNull();
});

test("links to posts on X in a message: x.com, twitter.com, mobile and i/web; no repeats; at most two", () => {
  expect(
    tweetIds(
      "olha https://x.com/a/status/11?s=20 e https://twitter.com/b_c/status/22 e de novo https://www.x.com/a/status/11",
    ),
  ).toEqual(["11", "22"]);
  expect(
    tweetIds(
      "https://mobile.twitter.com/i/web/status/33 https://x.com/i/status/44 https://x.com/z/status/55",
    ),
  ).toEqual(["33", "44"]);
  expect(
    tweetIds(
      "https://x.com/a https://x.com/a/likes https://example.com/a/status/1",
    ),
  ).toEqual([]);
});

test("the page asks once for each post; a failure that can pass is asked again", async () => {
  let calls = 0,
    fail = true;
  const load = createTweetLoader(async (id) => {
    calls++;
    if (fail) throw new Error("rate limited");
    return tweetFrom(raw({ id_str: id }));
  });
  expect(await load("7")).toBeNull();
  fail = false;
  expect((await load("7"))?.id).toBe("7");
  expect((await load("7"))?.id).toBe("7");
  expect(calls).toBe(2);
});
