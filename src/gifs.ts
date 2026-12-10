// The GIF tab of the composer's emoji picker (web/features/composer/GifGrid.svelte). The browser asks this Worker
// (src/api.ts, /api/gifs/*), and the Worker asks the GIF provider with the operator's key (the secret GIF_API_KEY),
// so the key never reaches the browser. The provider is one adapter that implements GifProvider
// (src/gifProvider.ts): to change the provider, change only that file.
//
// A picked GIF goes into the message as a file of the room: the Worker copies its `full` file from the provider's CDN
// (POST /api/books/:id/gifs) and keeps it like an upload. So the message shows it like any image, also in the native
// clients, and the people who read the room later do not load it from the provider.
import * as z from "zod/mini";
import { Gif, type GifFile, type GifsResult } from "../shared/schemas";
import { MAX_FILE_BYTES } from "../shared/composition";
import { requestBytes, RequestBytesError } from "./requestBytes";

/** GIFs per page. */
export const GIF_PAGE = 24;
/** The longest search text sent to the provider. */
export const GIF_QUERY_MAX = 100;
/** A page cursor (`pos`): the provider's offset, page or token, as text. */
export const GIF_POS = /^[\w.:-]{1,64}$/;
/** How long a page of the provider stays in the Worker's cache. GIPHY's beta keys allow about 100 calls an hour. */
export const GIF_CACHE_SECONDS = 600;
/** The file types a picked GIF can have. Both are images that the app draws inline (shared/composition.ts). */
export const GIF_TYPES = ["image/gif", "image/webp"];

/** The fetch that the service and the adapter use (a test passes a fake). */
export type GifFetch = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;
/** What each call to the provider gets. */
export type GifRequest = {
  /** GIF_API_KEY. */
  key: string;
  /** The language of the signed-in person, for the provider's search and its titles. */
  lang: "pt" | "en";
  /** A stable anonymous id of the person (a hash, never the email), for a provider that asks for one per user. */
  user: string;
  /** The `next` of the page before; undefined for the first page. */
  pos?: string;
  /** GIFs per page. */
  limit: number;
  fetch: GifFetch;
};
/** One page as the provider gives it, before the checks of `createGifService`. */
export type GifPage = { results: Gif[]; next: string | null };
/** The adapter of one GIF provider. */
export interface GifProvider {
  /** For logs and analytics. */
  name: string;
  /** The text that the provider's terms ask the picker to show ("Powered by …"), or null. */
  attribution: string | null;
  /** The GIFs that are popular now. */
  trending(req: GifRequest): Promise<GifPage>;
  /** The GIFs for a search text (trimmed, not empty, at most GIF_QUERY_MAX characters). */
  search(q: string, req: GifRequest): Promise<GifPage>;
  /** True only for a file on the provider's CDN (an https URL). The copy into a room fetches no other URL. */
  ownsMedia(url: URL): boolean;
}
/** The provider did not answer, or answered with an error or a shape the adapter does not know. */
export class GifProviderError extends Error {}

/** Pages already asked, shared by everyone (no person in the key): the same search in the cache's time costs no call. */
export type GifCache = {
  get(key: string): Promise<GifPage | null>;
  put(key: string, page: GifPage): Promise<void>;
};
const CachedPage = z.object({
  results: z.array(Gif),
  next: z.nullable(z.string()),
});
/** The part of the Worker's Cache API that the GIF cache uses. */
type EdgeCache = {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
};
const isEdgeCache = (value: unknown): value is EdgeCache =>
  !!value &&
  typeof value === "object" &&
  typeof Reflect.get(value, "match") === "function" &&
  typeof Reflect.get(value, "put") === "function";
/** The Worker's Cache API (caches.default, one cache in each Cloudflare data center). None outside a Worker. Read
 *  from globalThis, so the code also type-checks where the Cloudflare types are not loaded (the tooling tests). */
export function edgeGifCache(
  seconds = GIF_CACHE_SECONDS,
): GifCache | undefined {
  const storage: unknown = Reflect.get(globalThis, "caches");
  const cache: unknown =
    storage && typeof storage === "object"
      ? Reflect.get(storage, "default")
      : undefined;
  if (!isEdgeCache(cache)) return undefined;
  // The key is a URL that is never fetched; it holds no key and no person.
  const request = (key: string) =>
    new Request(`https://gif-cache.invalid/${encodeURIComponent(key)}`);
  return {
    async get(key) {
      const hit = await cache.match(request(key));
      if (!hit) return null;
      const page = CachedPage.safeParse(await hit.json().catch(() => null));
      return page.success ? page.data : null;
    },
    put: (key, page) =>
      cache.put(
        request(key),
        new Response(JSON.stringify(page), {
          headers: {
            "content-type": "application/json",
            "cache-control": `public, max-age=${seconds}`,
          },
        }),
      ),
  };
}

/** What the typed routes use (ApiServices.gifs). */
export type GifService = {
  /** "limit": the person asked too often. */
  trending(pos?: string): Promise<GifsResult | "limit">;
  search(q: string, pos?: string): Promise<GifsResult | "limit">;
  /** The bytes of a picked GIF's file. "bad": not a GIF file of the provider. "large": over MAX_FILE_BYTES. */
  file(
    url: string,
  ): Promise<{ type: string; body: ArrayBuffer } | "bad" | "large">;
};

const goodFile = (file: GifFile, provider: GifProvider) => {
  try {
    const url = new URL(file.url);
    return (
      url.protocol === "https:" &&
      provider.ownsMedia(url) &&
      Number.isFinite(file.w) &&
      Number.isFinite(file.h) &&
      file.w > 0 &&
      file.h > 0
    );
  } catch {
    return false;
  }
};

/** Only GIFs whose two files are on the provider's CDN, each id once; a bad cursor ends the list. */
export function cleanPage(
  page: GifPage,
  provider: GifProvider,
): Omit<GifsResult, "attribution"> {
  const seen = new Set<string>();
  const results = page.results.flatMap((gif) => {
    if (
      !gif.id ||
      seen.has(gif.id) ||
      !goodFile(gif.preview, provider) ||
      !goodFile(gif.full, provider)
    )
      return [];
    seen.add(gif.id);
    return [
      {
        id: gif.id,
        title: gif.title.slice(0, 200),
        preview: gif.preview,
        full: gif.full,
      },
    ];
  });
  const next =
    page.next !== null && GIF_POS.test(page.next) && results.length
      ? page.next
      : null;
  return { results, next };
}

/** The anonymous id of a person for the provider: a hash of the email with the session secret, so the provider
 *  cannot find the email from it. */
export async function gifUser(secret: string, email: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`gif:${secret}:${email.toLowerCase()}`),
  );
  return [...new Uint8Array(digest).slice(0, 16)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** The name of the file that a picked GIF gets in the room: its title, short and safe, with the type's extension. */
export function gifName(title: string, type: string): string {
  const base =
    title
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60)
      .replace(/-+$/, "") || "gif";
  return `${base}.${type === "image/webp" ? "webp" : "gif"}`;
}

export function createGifService(o: {
  key: string;
  provider: GifProvider;
  lang: "pt" | "en";
  user: () => Promise<string>;
  /** One request of this person for a page: false when over the limit. */
  allow: () => Promise<boolean>;
  cache?: GifCache;
  fetch?: GifFetch;
}): GifService {
  const fetcher: GifFetch = o.fetch ?? ((input, init) => fetch(input, init));
  async function page(q: string, raw?: string): Promise<GifsResult | "limit"> {
    if (!(await o.allow())) return "limit";
    const pos = raw && GIF_POS.test(raw) ? raw : undefined;
    const key = JSON.stringify([
      o.provider.name,
      o.lang,
      q.toLowerCase(),
      pos ?? "",
    ]);
    const attribution = o.provider.attribution;
    const cached = await o.cache?.get(key).catch(() => null);
    if (cached) return { ...cleanPage(cached, o.provider), attribution };
    const req: GifRequest = {
      key: o.key,
      lang: o.lang,
      user: await o.user(),
      pos,
      limit: GIF_PAGE,
      fetch: fetcher,
    };
    let answer: GifPage;
    try {
      answer = q
        ? await o.provider.search(q, req)
        : await o.provider.trending(req);
    } catch (error) {
      if (error instanceof GifProviderError) throw error;
      throw new GifProviderError(
        error instanceof Error ? error.message : String(error),
      );
    }
    const clean = cleanPage(answer, o.provider);
    await o.cache?.put(key, clean).catch(() => {});
    return { ...clean, attribution };
  }
  return {
    trending: (pos) => page("", pos),
    search: (q, pos) => page(q.trim().slice(0, GIF_QUERY_MAX), pos),
    async file(raw) {
      let url: URL;
      try {
        url = new URL(raw);
      } catch {
        return "bad";
      }
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        !o.provider.ownsMedia(url)
      )
        return "bad";
      let res: Response;
      try {
        // No redirect: a redirect could leave the provider's CDN.
        res = await fetcher(url.toString(), {
          redirect: "manual",
          headers: { accept: GIF_TYPES.join(",") },
        });
      } catch (error) {
        throw new GifProviderError(
          error instanceof Error ? error.message : String(error),
        );
      }
      if (!res.ok) {
        await res.body?.cancel().catch(() => {});
        throw new GifProviderError(`file answered ${res.status}`);
      }
      const type = (res.headers.get("content-type") ?? "")
        .split(";")[0]!
        .trim()
        .toLowerCase();
      if (!GIF_TYPES.includes(type)) {
        await res.body?.cancel().catch(() => {});
        return "bad";
      }
      try {
        return { type, body: await requestBytes(res, MAX_FILE_BYTES) };
      } catch (error) {
        if (error instanceof RequestBytesError)
          return error.reason === "limit" ? "large" : "bad";
        throw new GifProviderError(
          error instanceof Error ? error.message : String(error),
        );
      }
    },
  };
}
