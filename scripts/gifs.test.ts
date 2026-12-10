import { expect, test } from "bun:test";
import {
  cleanPage,
  type GifFetch,
  createGifService,
  GIF_PAGE,
  gifName,
  GifProviderError,
  gifUser,
  type GifCache,
  type GifPage,
  type GifProvider,
  type GifRequest,
} from "../src/gifs";
import { gifProvider } from "../src/gifProvider";
import { MAX_FILE_BYTES } from "../shared/composition";

const CDN = "https://media.example";
const gif = (id: string, host = CDN) => ({
  id,
  title: `GIF ${id}`,
  preview: { url: `${host}/${id}-small.gif`, w: 200, h: 150 },
  full: { url: `${host}/${id}.gif`, w: 480, h: 360 },
});
function provider(o: Partial<GifProvider> = {}): GifProvider {
  return {
    name: "fake",
    attribution: "Powered by Example",
    trending: async () => ({ results: [gif("a")], next: "24" }),
    search: async () => ({ results: [gif("b")], next: null }),
    ownsMedia: (url) => url.origin === CDN,
    ...o,
  };
}
function service(p: GifProvider, fetcher?: GifFetch, allow = true) {
  return createGifService({
    key: "key",
    provider: p,
    lang: "pt",
    user: async () => "user-hash",
    allow: async () => allow,
    fetch: fetcher,
  });
}
const fetchOf = (handler: (url: string, init?: RequestInit) => Response) =>
  (async (input: RequestInfo | URL, init?: RequestInit) =>
    handler(String(input), init)) satisfies GifFetch;

test("a page goes to the provider with the key, the language, the person's hash and the cursor", async () => {
  const seen: { q?: string; req: GifRequest }[] = [];
  const p = provider({
    trending: async (req) => {
      seen.push({ req });
      return { results: [gif("a")], next: "24" };
    },
    search: async (q, req) => {
      seen.push({ q, req });
      return { results: [gif("b")], next: null };
    },
  });
  const s = service(p);
  expect(await s.trending()).toEqual({
    results: [gif("a")],
    next: "24",
    attribution: "Powered by Example",
  });
  expect(await s.search("  gato  ", "24")).toEqual({
    results: [gif("b")],
    next: null,
    attribution: "Powered by Example",
  });
  await s.trending("<bad>");
  expect(
    seen.map(({ q, req }) => [
      q,
      req.key,
      req.lang,
      req.user,
      req.pos,
      req.limit,
    ]),
  ).toEqual([
    [undefined, "key", "pt", "user-hash", undefined, GIF_PAGE],
    ["gato", "key", "pt", "user-hash", "24", GIF_PAGE],
    [undefined, "key", "pt", "user-hash", undefined, GIF_PAGE],
  ]);
  expect(await service(p, undefined, false).trending()).toBe("limit");
});

test("a provider that throws becomes a GifProviderError", async () => {
  const broken = service(
    provider({
      trending: async () => {
        throw new TypeError("boom");
      },
    }),
  );
  await expect(broken.trending()).rejects.toBeInstanceOf(GifProviderError);
});

test("the Worker's cache: the same page (any person, any case) asks the provider once", async () => {
  let calls = 0;
  const store = new Map<string, GifPage>();
  const cache: GifCache = {
    get: async (key) => store.get(key) ?? null,
    put: async (key, page) => {
      store.set(key, page);
    },
  };
  const p = provider({
    search: async () => {
      calls++;
      return { results: [gif("b")], next: "24" };
    },
  });
  const make = (user: string) =>
    createGifService({
      key: "key",
      provider: p,
      lang: "pt",
      user: async () => user,
      allow: async () => true,
      cache,
    });
  const first = await make("one").search("Gato");
  const again = await make("two").search(" gato ");
  expect(again).toEqual(first);
  expect(calls).toBe(1);
  await make("one").search("gato", "24");
  expect(calls).toBe(2);
  // No person in the cache keys.
  expect([...store.keys()].join()).not.toContain("one");
});

const rendition = (
  url: string,
  width: string,
  height: string,
  webp?: string,
) => ({
  url,
  width,
  height,
  ...(webp ? { webp } : {}),
});
const giphyItem = (id: string) => ({
  id,
  title: ` ${id} GIF `,
  images: {
    fixed_width: rendition(
      `https://media1.giphy.com/media/${id}/200w.gif`,
      "200",
      "150",
      `https://media1.giphy.com/media/${id}/200w.webp`,
    ),
    downsized_medium: rendition(
      `https://media2.giphy.com/media/${id}/giphy.gif`,
      "480",
      "360",
    ),
    original: rendition(
      `https://media2.giphy.com/media/${id}/orig.gif`,
      "960",
      "720",
    ),
  },
});

test("GIPHY: trending and search, pg-13, the offset as the cursor, the renditions and the CDN hosts", async () => {
  const asked: URL[] = [];
  const answer = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  const fetcher = fetchOf((url) => {
    const u = new URL(url);
    asked.push(u);
    if (u.searchParams.get("q") === "down") return answer({}, 429);
    if (u.searchParams.get("q") === "odd") return answer({ data: "x" });
    if (u.pathname.endsWith("/search"))
      return answer({
        data: [giphyItem("c")],
        pagination: { total_count: 25, count: 1, offset: 24 },
      });
    return answer({
      data: [
        giphyItem("a"),
        { id: "no-images", images: {} },
        {
          ...giphyItem("b"),
          images: { fixed_width: giphyItem("b").images.fixed_width },
        },
      ],
      pagination: { total_count: 500, count: 3, offset: 0 },
    });
  });
  const req = (pos?: string): GifRequest => ({
    key: "k",
    lang: "pt",
    user: "u",
    pos,
    limit: 24,
    fetch: fetcher,
  });
  const trending = await gifProvider.trending(req());
  expect(trending).toEqual({
    results: [
      {
        id: "a",
        title: "a GIF",
        preview: {
          url: "https://media1.giphy.com/media/a/200w.webp",
          w: 200,
          h: 150,
        },
        full: {
          url: "https://media2.giphy.com/media/a/giphy.gif",
          w: 480,
          h: 360,
        },
      },
    ],
    next: "3",
  });
  const search = await gifProvider.search("gato", req("24"));
  // The last page: offset + count reaches total_count.
  expect(search.next).toBeNull();
  expect(search.results.map((g) => g.id)).toEqual(["c"]);
  const [t, s] = asked;
  expect(t!.origin + t!.pathname).toBe(
    "https://api.giphy.com/v1/gifs/trending",
  );
  expect(Object.fromEntries(t!.searchParams)).toEqual({
    api_key: "k",
    limit: "24",
    offset: "0",
    rating: "pg-13",
  });
  expect(Object.fromEntries(s!.searchParams)).toEqual({
    api_key: "k",
    limit: "24",
    offset: "24",
    rating: "pg-13",
    q: "gato",
    lang: "pt",
  });
  await expect(gifProvider.search("down", req())).rejects.toBeInstanceOf(
    GifProviderError,
  );
  await expect(gifProvider.search("odd", req())).rejects.toBeInstanceOf(
    GifProviderError,
  );
  expect(gifProvider.attribution).toBe("Powered by GIPHY");
  for (const ok of [
    "https://media.giphy.com/x.gif",
    "https://media3.giphy.com/x.gif",
    "https://i.giphy.com/x.gif",
  ])
    expect(gifProvider.ownsMedia(new URL(ok))).toBe(true);
  for (const bad of [
    "http://media.giphy.com/x.gif",
    "https://giphy.com.evil.example/x.gif",
    "https://media.giphy.com.evil.example/x.gif",
    "https://api.giphy.com/x",
  ])
    expect(gifProvider.ownsMedia(new URL(bad))).toBe(false);
});

test("cleanPage keeps only GIFs whose files are on the provider's CDN, once each, and checks the cursor", () => {
  const p = provider();
  const page: GifPage = {
    results: [
      gif("a"),
      gif("a"),
      gif("evil", "https://evil.example"),
      {
        ...gif("http"),
        full: { url: "http://media.example/x.gif", w: 1, h: 1 },
      },
      { ...gif("zero"), preview: { url: `${CDN}/z.gif`, w: 0, h: 10 } },
      { ...gif("nan"), full: { url: `${CDN}/n.gif`, w: NaN, h: 10 } },
      { ...gif(""), id: "" },
      gif("b"),
    ],
    next: "48",
  };
  expect(cleanPage(page, p)).toEqual({
    results: [gif("a"), gif("b")],
    next: "48",
  });
  expect(cleanPage({ ...page, next: "a b" }, p).next).toBeNull();
  // Nothing on the page: no next page either (no loop over an empty provider).
  expect(cleanPage({ results: [], next: "48" }, p).next).toBeNull();
});

test("file: only an https file of the provider's CDN, with no redirect, a GIF or WebP type and a size limit", async () => {
  const asked: { url: string; redirect?: RequestRedirect }[] = [];
  const s = service(
    provider(),
    fetchOf((url, init) => {
      asked.push({ url, redirect: init?.redirect });
      if (url.endsWith("/moved.gif"))
        return new Response(null, {
          status: 302,
          headers: { location: "https://evil.example/" },
        });
      if (url.endsWith("/page.gif"))
        return new Response("<html>", {
          headers: { "content-type": "text/html" },
        });
      if (url.endsWith("/big.gif"))
        return new Response(new Uint8Array(MAX_FILE_BYTES + 1), {
          headers: { "content-type": "image/gif" },
        });
      if (url.endsWith("/a.webp"))
        return new Response(new Uint8Array([1, 2]), {
          headers: { "content-type": "image/webp" },
        });
      return new Response(new Uint8Array([1, 2, 3]), {
        headers: { "content-type": "image/gif; charset=binary" },
      });
    }),
  );
  const ok = await s.file(`${CDN}/a.gif`);
  expect(ok).not.toBeString();
  if (typeof ok !== "string") {
    expect(ok.type).toBe("image/gif");
    expect(ok.body.byteLength).toBe(3);
  }
  const webp = await s.file(`${CDN}/a.webp`);
  expect(typeof webp !== "string" && webp.type).toBe("image/webp");
  expect(await s.file("https://evil.example/a.gif")).toBe("bad");
  expect(await s.file("http://media.example/a.gif")).toBe("bad");
  expect(await s.file("https://user:pw@media.example/a.gif")).toBe("bad");
  expect(await s.file("not a url")).toBe("bad");
  expect(await s.file(`${CDN}/page.gif`)).toBe("bad");
  expect(await s.file(`${CDN}/big.gif`)).toBe("large");
  await expect(s.file(`${CDN}/moved.gif`)).rejects.toBeInstanceOf(
    GifProviderError,
  );
  // The rejected URLs never reached fetch, and every fetch refused to follow a redirect.
  expect(asked.every(({ url }) => url.startsWith(`${CDN}/`))).toBe(true);
  expect(asked.every(({ redirect }) => redirect === "manual")).toBe(true);
});

test("gifName and gifUser", async () => {
  expect(gifName("Bom dia, café!", "image/gif")).toBe("bom-dia-cafe.gif");
  expect(gifName("", "image/webp")).toBe("gif.webp");
  expect(gifName("🎉🎉", "image/gif")).toBe("gif.gif");
  expect(gifName("a".repeat(100), "image/gif")).toBe(`${"a".repeat(60)}.gif`);
  const one = await gifUser("secret", "Ana@Example.test");
  expect(one).toMatch(/^[0-9a-f]{32}$/);
  expect(await gifUser("secret", "ana@example.test")).toBe(one);
  expect(await gifUser("other", "ana@example.test")).not.toBe(one);
  expect(one).not.toContain("ana");
});
